/**
 * 初始化种子数据
 *
 * - 超级管理员：admin / admin123（SEED_ADMIN_PASSWORD 可覆盖）
 * - VIEWER 演示账号：viewer / viewer123
 * - 两级条目（收入/支出各一套，目录章节式编号）
 * - 示例客户 ×2、账户（现金/公司支票户）
 *
 * 全部幂等（upsert / 存在性检查），可重复执行。
 */

import { PrismaClient, category_type, account_type, user_role } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function seedUsers() {
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'admin123'
  const adminHash = await bcrypt.hash(adminPassword, 10)

  await prisma.users.upsert({
    where: { username: 'admin' },
    update: { password_hash: adminHash, role: 'SUPER_ADMIN', status: 'active', full_name: '超级管理员' },
    create: {
      username: 'admin',
      password_hash: adminHash,
      full_name: '超级管理员',
      role: user_role.SUPER_ADMIN,
      status: 'active',
    },
  })

  const viewerHash = await bcrypt.hash('viewer123', 10)
  await prisma.users.upsert({
    where: { username: 'viewer' },
    update: { password_hash: viewerHash, role: 'VIEWER', status: 'active', full_name: '只读演示账号' },
    create: {
      username: 'viewer',
      password_hash: viewerHash,
      full_name: '只读演示账号',
      role: user_role.VIEWER,
      status: 'active',
    },
  })
}

const categoryTree: { type: category_type; parents: { name: string; children: string[] }[] }[] = [
  {
    type: category_type.INCOME,
    parents: [
      { name: '主营业务收入', children: ['运费收入', '仓储收入', '代理服务收入'] },
      { name: '其他收入', children: ['利息收入', '杂项收入'] },
    ],
  },
  {
    type: category_type.EXPENSE,
    parents: [
      // 支出按支付渠道二级直接记账，费用性质写在摘要
      { name: '支出记录', children: ['银行卡', '信用卡/油卡', '现金', '手写支票'] },
    ],
  },
]

async function seedCategories() {
  for (const group of categoryTree) {
    let parentOrder = 0
    for (const p of group.parents) {
      parentOrder += 10
      let parent = await prisma.category.findFirst({
        where: { name: p.name, category_type: group.type, parent_id: null },
      })
      const parentCode = String(parentOrder)
      if (!parent) {
        parent = await prisma.category.create({
          data: { name: p.name, code: parentCode, category_type: group.type, sort_order: parentOrder },
        })
      }
      let childOrder = 0
      let childIndex = 0
      for (const childName of p.children) {
        childOrder += 10
        childIndex += 1
        const exists = await prisma.category.findFirst({
          where: { name: childName, category_type: group.type, parent_id: parent.id },
        })
        if (!exists) {
          await prisma.category.create({
            data: {
              name: childName,
              code: `${parentCode}-${childIndex}`,
              category_type: group.type,
              parent_id: parent.id,
              sort_order: childOrder,
            },
          })
        }
      }
    }
  }
}

async function seedCustomers() {
  const customers = [
    { code: 'C001', name: 'GNG Logistics' },
    { code: 'C002', name: '示例客户A' },
  ]
  for (const c of customers) {
    await prisma.customer.upsert({
      where: { code: c.code },
      update: { name: c.name },
      create: c,
    })
  }
}

async function seedAccounts() {
  const accounts: { account_type: account_type; name: string; bank_name?: string; remark?: string }[] = [
    { account_type: account_type.CASH, name: '现金', remark: '现金支出备用金' },
    { account_type: account_type.CHECK, name: '公司支票户', bank_name: '', remark: '公司手写支票账户' },
  ]
  for (const a of accounts) {
    const exists = await prisma.account.findFirst({
      where: { name: a.name, account_type: a.account_type },
    })
    if (!exists) {
      await prisma.account.create({ data: a })
    }
  }
}

async function main() {
  await seedUsers()
  await seedCategories()
  await seedCustomers()
  await seedAccounts()

  const [userCount, categoryCount, customerCount, accountCount] = await Promise.all([
    prisma.users.count(),
    prisma.category.count(),
    prisma.customer.count(),
    prisma.account.count(),
  ])
  console.log(`种子数据完成：用户 ${userCount}（admin/admin123、viewer/viewer123）、条目 ${categoryCount}、客户 ${customerCount}、账户 ${accountCount}`)
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (e) => {
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })
