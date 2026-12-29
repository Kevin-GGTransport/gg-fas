import { NextRequest, NextResponse } from 'next/server'
import * as XLSX from 'xlsx'
import type { Prisma } from '@prisma/client'
import { addSystemFields, handleError, requireRole } from '@/lib/api/helpers'
import { WRITE_ROLES } from '@/lib/auth/permissions'
import prisma from '@/lib/prisma'

/** 信用卡/油卡账单表头 → 字段映射（含常见别名） */
const HEADER_MAP: Record<string, string> = {
  交易日: 'txn_date',
  交易日期: 'txn_date',
  记账日: 'post_date',
  记账日期: 'post_date',
  卡号: 'card_no',
  卡号末四位: 'card_no',
  末四位: 'card_no',
  商户名称: 'merchant_name',
  交易描述: 'merchant_name',
  交易类型: 'txn_type',
  交易金额: 'amount',
  币种: 'currency',
  人民币金额: 'cny_amount',
  摘要: 'summary',
}

/** 单文件最大行数 */
const MAX_ROWS = 5000

interface ParsedRow {
  txn_date: string | null
  post_date: string
  card_no: string | null
  merchant_name: string | null
  txn_type: string | null
  amount: number
  currency: string
  cny_amount: number | null
  summary: string | null
}

function normalizeDate(raw: string): string | null {
  const s = raw.trim().replace(/年|月/g, '-').replace(/日/g, '').replace(/\//g, '-')
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (!m) return null
  const [, y, mo, d] = m
  const padded = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`
  return /^\d{4}-\d{2}-\d{2}$/.test(padded) ? padded : null
}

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
 * 信用卡/油卡账单 Excel 导入
 * POST /api/card-transactions/import（multipart/form-data：file + account_id）
 *
 * 必须有记账日与交易金额；同账户下 记账日+交易日+金额+卡号+商户 一致视为重复跳过。
 */
export async function POST(request: NextRequest) {
  try {
    // 1. 权限检查（写操作）
    const authResult = await requireRole(WRITE_ROLES)
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const formData = await request.formData()
    const file = formData.get('file')
    const accountId = Number(formData.get('account_id'))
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

    // 5. 逐行解析
    const parsed: ParsedRow[] = []
    const errors: string[] = []
    rows.forEach((row, i) => {
      const mapped: Record<string, string> = {}
      for (const [header, value] of Object.entries(row)) {
        const key = HEADER_MAP[header.trim()]
        if (key) mapped[key] = String(value ?? '')
      }
      const rowNo = i + 2
      const postDate = normalizeDate(mapped.post_date ?? '')
      if (!postDate) {
        errors.push(`第 ${rowNo} 行：记账日无法识别（${mapped.post_date || '空'}）`)
        return
      }
      const amountRaw = parseNumber(mapped.amount ?? '')
      if (amountRaw === null || amountRaw === 0) {
        errors.push(`第 ${rowNo} 行：交易金额无法识别（${mapped.amount || '空'}）`)
        return
      }
      parsed.push({
        txn_date: mapped.txn_date ? normalizeDate(mapped.txn_date) : null,
        post_date: postDate,
        card_no: toText(mapped.card_no ?? '', 50),
        merchant_name: toText(mapped.merchant_name ?? '', 200),
        txn_type: toText(mapped.txn_type ?? '', 50),
        amount: amountRaw,
        currency: normalizeCurrency(mapped.currency ?? ''),
        cny_amount: mapped.cny_amount ? parseNumber(mapped.cny_amount) : null,
        summary: toText(mapped.summary ?? '', 500),
      })
    })

    // 6. 查重：同账户下 记账日+交易日+金额+卡号+商户 一致视为已导入
    const dedupKey = (r: ParsedRow) =>
      `${r.post_date}|${r.txn_date ?? ''}|${r.amount.toFixed(2)}|${r.card_no ?? ''}|${r.merchant_name ?? ''}`
    const existing = await prisma.card_transaction.findMany({
      where: { account_id: BigInt(accountId) },
      select: { post_date: true, txn_date: true, amount: true, card_no: true, merchant_name: true },
    })
    const ymd = (d: Date) =>
      `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
    const existingKeys = new Set(
      existing.map((e) => {
        const txnYmd = e.txn_date ? ymd(e.txn_date as unknown as Date) : ''
        return `${ymd(e.post_date as unknown as Date)}|${txnYmd}|${Number(e.amount).toFixed(2)}|${e.card_no ?? ''}|${e.merchant_name ?? ''}`
      })
    )

    let skipped = 0
    const fresh: ParsedRow[] = []
    for (const r of parsed) {
      if (existingKeys.has(dedupKey(r))) {
        skipped++
      } else {
        fresh.push(r)
        existingKeys.add(dedupKey(r))
      }
    }

    // 7. 批量入库
    let inserted = 0
    if (fresh.length > 0) {
      const systemFields = await addSystemFields({}, authResult.user, true)
      await prisma.card_transaction.createMany({
        data: fresh.map((r) => ({
          ...r,
          txn_date: r.txn_date ? new Date(r.txn_date) : null,
          post_date: new Date(r.post_date),
          account_id: BigInt(accountId),
          ...systemFields,
        })) as unknown as Prisma.card_transactionCreateManyInput[],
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
    return handleError(error, '导入信用卡/油卡账单失败')
  }
}
