/**
 * API 工具函数
 * 包含登录检查、角色检查、分页、错误处理、系统字段等通用功能
 */

import { NextResponse } from 'next/server';
import type { Session } from 'next-auth';
import { ZodError } from 'zod';
import { auth } from '@/auth';

export type AuthCheckResult = {
  error: NextResponse | null;
  user: Session['user'] | null;
};

/**
 * 检查用户是否登录
 */
export async function checkAuth(): Promise<AuthCheckResult> {
  const session = await auth();
  if (!session?.user) {
    return {
      error: NextResponse.json(
        { error: '请先登录' },
        { status: 401 }
      ),
      user: null,
    };
  }
  return {
    error: null,
    user: session.user,
  };
}

/**
 * 检查用户角色（登录 + 角色双重校验）
 * @param allowedRoles 允许的角色列表
 */
export async function requireRole(allowedRoles: string[]): Promise<AuthCheckResult> {
  const result = await checkAuth();
  if (result.error) {
    return result;
  }
  const user = result.user;
  if (!user || !allowedRoles.includes(user.role || '')) {
    return {
      error: NextResponse.json(
        { error: '权限不足，无法执行此操作' },
        { status: 403 }
      ),
      user: null,
    };
  }
  return {
    error: null,
    user,
  };
}

/**
 * 解析分页参数
 */
export function parsePaginationParams(searchParams: URLSearchParams, defaultSort: string = 'created_at', defaultOrder: 'asc' | 'desc' = 'desc', maxLimit: number = 200) {
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
  // 支持 unlimited=true 或 limit=0 表示无限制（用于主数据下拉搜索）
  const unlimited = searchParams.get('unlimited') === 'true' || searchParams.get('limit') === '0';
  let limit: number;
  if (unlimited) {
    // 无限制时使用一个非常大的数字（但不超过数据库限制）
    limit = 50000;
  } else {
    limit = Math.min(maxLimit, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)));
  }
  const sort = searchParams.get('sort') || defaultSort;
  const order = searchParams.get('order') === 'asc' ? 'asc' : (searchParams.get('order') === 'desc' ? 'desc' : defaultOrder);

  return { page, limit, sort, order };
}

/**
 * 构建分页响应
 */
export function buildPaginationResponse(data: unknown[], total: number, page: number, limit: number) {
  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * 处理 Zod 验证错误
 */
export function handleValidationError(error: ZodError) {
  const details = error.issues.map((err) => ({
    field: err.path.join('.'),
    message: err.message,
  }));

  return NextResponse.json(
    {
      error: '数据验证失败',
      details,
    },
    { status: 400 }
  );
}

/**
 * 处理数据库唯一约束错误
 */
export function handleUniqueConstraintError(error: unknown, fieldName: string) {
  if (isPrismaError(error) && error.code === 'P2002') {
    return NextResponse.json(
      {
        error: `${fieldName}已存在`,
      },
      { status: 409 }
    );
  }
  return null;
}

/**
 * 处理外键约束错误（删除时有关联数据）
 */
export function handleForeignKeyError(error: unknown, message: string) {
  if (isPrismaError(error) && error.code === 'P2003') {
    // 根据错误消息判断是创建还是删除操作
    // 如果是创建操作，提供更合适的错误消息
    const errorMessage = error.message || ''
    if (errorMessage.includes('create') || errorMessage.includes('insert') || errorMessage.includes('Foreign key constraint')) {
      // 创建操作的外键错误，提供更具体的错误信息
      return NextResponse.json(
        {
          error: message || '数据关联错误，请检查关联字段是否正确',
        },
        { status: 400 }
      );
    }
    // 删除操作的外键错误
    return NextResponse.json(
      {
        error: message || '有关联数据，无法删除',
      },
      { status: 409 }
    );
  }
  return null;
}

/** Prisma 已知错误形状（P2002 唯一约束 / P2003 外键 / P2025 未找到） */
type PrismaKnownError = Error & { code: string; meta?: unknown };

function isPrismaError(error: unknown): error is PrismaKnownError {
  return (
    typeof error === 'object' &&
    error !== null &&
    error instanceof Error &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  );
}

/**
 * 处理通用错误
 */
export function handleError(error: unknown, defaultMessage: string = '操作失败') {
  // 生产环境只记录错误，不输出详细信息
  if (process.env.NODE_ENV === 'development') {
    console.error('API Error:', error);
  } else {
    // 生产环境只记录错误消息
    console.error('API Error:', error instanceof Error ? error.message : defaultMessage);
  }

  // 尝试处理已知错误
  const uniqueError = handleUniqueConstraintError(error, '资源');
  if (uniqueError) return uniqueError;

  const fkError = handleForeignKeyError(error, '');
  if (fkError) return fkError;

  // 记录未找到错误（P2025 → 404）
  if (isPrismaError(error) && error.code === 'P2025') {
    return NextResponse.json({ error: '数据不存在或已被删除' }, { status: 404 });
  }

  // 返回错误：优先使用原始错误信息，便于前端展示
  const message = error instanceof Error ? error.message : defaultMessage;

  return NextResponse.json({ error: message }, { status: 500 });
}

/**
 * 自动添加系统维护字段（创建人/时间、修改人/时间）
 *
 * created_by / updated_by 不加 FK 约束，直接写入用户 ID（跟随 ERP 惯例）。
 */
export async function addSystemFields(
  data: Record<string, unknown>,
  user: Session['user'] | null,
  isCreate: boolean = true
): Promise<Record<string, unknown>> {
  const userId = user?.id || null;
  const now = new Date();
  const userIdAsBigInt = userId != null ? BigInt(userId) : null;

  if (isCreate) {
    if (!data.created_by && userIdAsBigInt != null) data.created_by = userIdAsBigInt;
    if (!data.created_at) data.created_at = now;
    if (!data.updated_by && userIdAsBigInt != null) data.updated_by = userIdAsBigInt;
    if (!data.updated_at) data.updated_at = now;
  } else {
    if (userIdAsBigInt != null) data.updated_by = userIdAsBigInt;
    data.updated_at = now;
    delete data.created_by;
    delete data.created_at;
  }

  return data;
}

/**
 * 数据库 DATE 仅表示日历日：按运行环境本地日期格式化为 YYYY-MM-DD，
 * 避免 toISOString() 的 UTC 换算导致与库中日期差一天。
 */
function formatLocalDateYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Prisma @db.Date 等「纯日历」字段：序列化时用本地日历，不做 UTC 偏移 */
const DATE_ONLY_LOCAL_KEYS = new Set<string>([
  'bill_date',
  'expense_date',
]);

/**
 * 将 BigInt 和 Decimal 转换为字符串（用于 JSON 响应）
 * @param fieldKey 递归时传入对象属性名，用于 bill_date 等纯日期字段的正确序列化
 */
export function serializeBigInt(obj: unknown, fieldKey?: string): unknown {
  if (obj === null || obj === undefined) {
    return obj;
  }

  // 处理 Date 对象 - 必须在检查 object 类型之前
  if (obj instanceof Date) {
    // 检查日期是否有效
    if (isNaN(obj.getTime())) {
      return null;
    }
    if (fieldKey && DATE_ONLY_LOCAL_KEYS.has(fieldKey)) {
      return formatLocalDateYMD(obj);
    }
    // 对于 TIMESTAMPTZ 等：午夜 UTC 的 DATE 仍用 UTC 日界线拆成 YYYY-MM-DD（兼容旧行为）
    const iso = obj.toISOString();
    if (iso.endsWith('T00:00:00.000Z')) {
      return iso.split('T')[0];
    }
    return iso;
  }

  if (typeof obj === 'bigint') {
    return obj.toString();
  }

  if (typeof obj === 'object') {
    // 处理 Prisma Decimal 类型（有 toNumber 方法）
    const maybeDecimal = obj as { toString?: unknown; toNumber?: unknown };
    if (typeof maybeDecimal.toString === 'function' && typeof maybeDecimal.toNumber === 'function') {
      return maybeDecimal.toString();
    }

    if (Array.isArray(obj)) {
      return (obj as unknown[]).map((item) => serializeBigInt(item));
    }

    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      result[key] = serializeBigInt(value, key);
    }
    return result;
  }

  return obj;
}
