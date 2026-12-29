/**
 * 权限分配：角色 → 模块读写映射（代码级配置，无后台动态配权）
 *
 * 角色说明：
 * - SUPER_ADMIN 超级管理员：全部模块读写 + 用户管理
 * - ADMIN       管理员：业务模块（收入/支出/基础数据）读写
 * - VIEWER      查看者：业务模块只读
 *
 * 执行点：
 * - API 层：lib/api/helpers.ts 的 requireRole()
 * - UI 层：侧边栏菜单显隐（app-sidebar.tsx）、写操作按钮显隐
 */

export type PermissionModule =
  | 'dashboard'
  | 'income'
  | 'income-bills'
  | 'expense'
  | 'base-data'
  | 'user-management'

export type PermissionAction = 'read' | 'write'

type ModulePermission = { read: boolean; write: boolean }

const FULL: ModulePermission = { read: true, write: true }
const READ_ONLY: ModulePermission = { read: true, write: false }
const NONE: ModulePermission = { read: false, write: false }

const ROLE_MODULE_PERMISSIONS: Record<string, Record<PermissionModule, ModulePermission>> = {
  SUPER_ADMIN: {
    dashboard: FULL,
    income: FULL,
    'income-bills': FULL,
    expense: FULL,
    'base-data': FULL,
    'user-management': FULL,
  },
  ADMIN: {
    dashboard: FULL,
    income: FULL,
    'income-bills': FULL,
    expense: FULL,
    'base-data': FULL,
    'user-management': NONE,
  },
  VIEWER: {
    dashboard: FULL,
    income: READ_ONLY,
    'income-bills': READ_ONLY,
    expense: READ_ONLY,
    'base-data': READ_ONLY,
    'user-management': NONE,
  },
}

/** 判断角色在指定模块是否有指定操作权限 */
export function can(
  role: string | null | undefined,
  module: PermissionModule,
  action: PermissionAction
): boolean {
  if (!role) return false
  const perms = ROLE_MODULE_PERMISSIONS[role]?.[module]
  return perms ? perms[action] : false
}

/** 业务写操作（POST/PUT/DELETE）统一允许的角色 */
export const WRITE_ROLES = ['SUPER_ADMIN', 'ADMIN']

/** 角色显示名 */
export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: '超级管理员',
  ADMIN: '管理员',
  VIEWER: '查看者',
}
