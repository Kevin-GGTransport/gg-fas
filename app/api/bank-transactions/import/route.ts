import { NextRequest, NextResponse } from 'next/server'
import * as XLSX from 'xlsx'
import type { Prisma } from '@prisma/client'
import { addSystemFields, handleError, requireRole, serializeBigInt } from '@/lib/api/helpers'
import { WRITE_ROLES } from '@/lib/auth/permissions'
import prisma from '@/lib/prisma'

/** 银行账单表头 → 字段映射（按导出格式） */
const HEADER_MAP: Record<string, string> = {
  记账日期: 'post_date',
  货币: 'currency',
  交易金额: 'amount',
  交易类型: 'txn_type',
  对方账户名: 'counterparty_name',
  对方账号: 'counterparty_account',
  借贷标识: 'debit_credit',
  余额: 'balance',
  摘要: 'summary',
  附言: 'message',
  交易渠道: 'channel',
}

/** 单文件最大行数（防误传大文件） */
const MAX_ROWS = 5000

interface ParsedRow {
  post_date: string
  currency: string
  amount: number
  debit_credit: 'DEBIT' | 'CREDIT'
  balance: number | null
  txn_type: string | null
  counterparty_name: string | null
  counterparty_account: string | null
  summary: string | null
  message: string | null
  channel: string | null
}

/** 归一化日期：支持 2024-09-04 / 2024/9/4 / 2024年9月4日 → YYYY-MM-DD，失败返回 null */
function normalizeDate(raw: string): string | null {
  const s = raw.trim().replace(/年|月/g, '-').replace(/日/g, '').replace(/\//g, '-')
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (!m) return null
  const [, y, mo, d] = m
  const padded = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`
  return /^\d{4}-\d{2}-\d{2}$/.test(padded) ? padded : null
}

/** 币种归一：RMB/人民币 → CNY，其余取前 3 位大写 */
function normalizeCurrency(raw: string): string {
  const s = raw.trim().toUpperCase()
  if (s === 'RMB' || s === '人民币' || s === '') return 'CNY'
  return s.slice(0, 3)
}

function parseNumber(raw: string): number | null {
  const n = Number(raw.replace(/,/g, '').trim())
  return Number.isFinite(n) ? n : null
}

function toText(raw: string, max: number): string | null {
  const s = raw.trim()
  return s === '' ? null : s.slice(0, max)
}

/**
 * 银行账单 Excel 导入
 * POST /api/bank-transactions/import（multipart/form-data：file + account_id）
 *
 * 解析规则：
 * - 表头按「记账日期/货币/交易金额/交易类型/对方账户名/对方账号/借贷标识/余额/摘要/附言/交易渠道」映射，其余列忽略
 * - 借贷标识：含「借」→ DEBIT，含「贷」→ CREDIT；缺失时按金额符号判断
 * - 同账户下 日期+金额+对方账号+摘要 完全一致视为重复，跳过
 */
export async function POST(request: NextRequest) {
  try {
    // 1. 权限检查（写操作）
    const authResult = await requireRole(WRITE_ROLES)
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const formData = await request.formData()
    const file = formData.get('file')
    const accountIdRaw = formData.get('account_id')
    const accountId = Number(accountIdRaw)
    if (!(file instanceof File) || !Number.isInteger(accountId) || accountId <= 0) {
      return NextResponse.json({ error: '请选择账户并上传 Excel 文件' }, { status: 400 })
    }

    // 3. 存在性检查：账户须存在且启用
    const account = await prisma.account.findUnique({ where: { id: BigInt(accountId) } })
    if (!account || account.status !== 'active') {
      return NextResponse.json({ error: '账户不存在或已停用' }, { status: 400 })
    }

    // 4. 解析 Excel
    const buffer = Buffer.from(await file.arrayBuffer())
    let rows: Record<string, string>[] = []
    try {
      const wb = XLSX.read(buffer, { type: 'buffer', raw: false })
      const sheet = wb.Sheets[wb.SheetNames[0]]
      if (!sheet) {
        return NextResponse.json({ error: 'Excel 中没有工作表' }, { status: 400 })
      }
      rows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet, { defval: '', raw: false })
    } catch {
      return NextResponse.json({ error: 'Excel 文件解析失败，请确认为 .xlsx 格式' }, { status: 400 })
    }
    if (rows.length === 0) {
      return NextResponse.json({ error: 'Excel 中没有数据行' }, { status: 400 })
    }
    if (rows.length > MAX_ROWS) {
      return NextResponse.json({ error: `单次最多导入 ${MAX_ROWS} 行（当前 ${rows.length} 行）` }, { status: 400 })
    }

    // 5. 逐行解析（表头 trim 后映射）
    const parsed: ParsedRow[] = []
    const errors: string[] = []
    rows.forEach((row, i) => {
      const mapped: Record<string, string> = {}
      for (const [header, value] of Object.entries(row)) {
        const key = HEADER_MAP[header.trim()]
        if (key) mapped[key] = String(value ?? '')
      }
      const rowNo = i + 2 // Excel 行号（含表头）
      const postDate = normalizeDate(mapped.post_date ?? '')
      if (!postDate) {
        errors.push(`第 ${rowNo} 行：记账日期无法识别（${mapped.post_date || '空'}）`)
        return
      }
      const amountRaw = parseNumber(mapped.amount ?? '')
      if (amountRaw === null || amountRaw === 0) {
        errors.push(`第 ${rowNo} 行：交易金额无法识别（${mapped.amount || '空'}）`)
        return
      }
      let debitCredit: 'DEBIT' | 'CREDIT'
      const flag = (mapped.debit_credit ?? '').trim()
      if (flag.includes('借')) debitCredit = 'DEBIT'
      else if (flag.includes('贷')) debitCredit = 'CREDIT'
      else debitCredit = amountRaw < 0 ? 'DEBIT' : 'CREDIT'

      const balance = mapped.balance ? parseNumber(mapped.balance) : null
      parsed.push({
        post_date: postDate,
        currency: normalizeCurrency(mapped.currency ?? ''),
        amount: Math.abs(amountRaw),
        debit_credit: debitCredit,
        balance: balance === null || Number.isNaN(balance) ? null : balance,
        txn_type: toText(mapped.txn_type ?? '', 50),
        counterparty_name: toText(mapped.counterparty_name ?? '', 200),
        counterparty_account: toText(mapped.counterparty_account ?? '', 100),
        summary: toText(mapped.summary ?? '', 500),
        message: toText(mapped.message ?? '', 500),
        channel: toText(mapped.channel ?? '', 100),
      })
    })

    // 6. 查重：同账户下 日期+金额+对方账号+摘要 一致视为已导入
    const dedupKey = (r: ParsedRow) =>
      `${r.post_date}|${r.amount.toFixed(2)}|${r.counterparty_account ?? ''}|${r.summary ?? ''}`
    const existing = await prisma.bank_transaction.findMany({
      where: { account_id: BigInt(accountId) },
      select: { post_date: true, amount: true, counterparty_account: true, summary: true },
    })
    const existingKeys = new Set(
      existing.map((e) => {
        const d = e.post_date as unknown as Date
        const ymd = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
        return `${ymd}|${Number(e.amount).toFixed(2)}|${e.counterparty_account ?? ''}|${e.summary ?? ''}`
      })
    )

    let skipped = 0
    const fresh: ParsedRow[] = []
    for (const r of parsed) {
      if (existingKeys.has(dedupKey(r))) {
        skipped++
      } else {
        fresh.push(r)
        existingKeys.add(dedupKey(r)) // 文件内部也去重
      }
    }

    // 7. 批量入库
    let inserted = 0
    if (fresh.length > 0) {
      const systemFields = await addSystemFields({}, authResult.user, true)
      await prisma.bank_transaction.createMany({
        data: fresh.map((r) => ({
          ...r,
          post_date: new Date(r.post_date),
          account_id: BigInt(accountId),
          ...systemFields,
        })) as unknown as Prisma.bank_transactionCreateManyInput[],
      })
      inserted = fresh.length
    }

    // 8. 返回响应
    return NextResponse.json({
      data: {
        inserted,
        skipped,
        failed: errors.length,
        errors: errors.slice(0, 5),
        total: rows.length,
      },
      message: `导入完成：新增 ${inserted} 条，跳过重复 ${skipped} 条，失败 ${errors.length} 条`,
    })
  } catch (error) {
    return handleError(error, '导入银行账单失败')
  }
}
