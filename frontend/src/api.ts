import usersSeed from '../../dummy-database/users.json'
import farmersSeed from '../../dummy-database/farmers.json'
import milkSeed from '../../dummy-database/milk.json'
import productsSeed from '../../dummy-database/products.json'
import transactionsSeed from '../../dummy-database/transactions.json'
import branchesSeed from '../../dummy-database/branches.json'
import entriesSeed from '../../dummy-database/entries.json'

export type Collection = 'users' | 'sub-admins' | 'farmers' | 'milk' | 'products' | 'transactions' | 'branches' | 'entries'
type Identity = { id: string; role: string; branchId?: string | null; farmerId?: string; token?: string }
type LoginCredentials = { email: string; password: string }

const seeds: Record<Collection, Record<string, unknown>[]> = {
  users: usersSeed,
  'sub-admins': usersSeed,
  farmers: farmersSeed,
  milk: milkSeed,
  products: productsSeed,
  transactions: transactionsSeed,
  branches: branchesSeed,
  entries: entriesSeed,
}
const backendUrl = import.meta.env.VITE_API_URL?.replace(/\/$/, '')
let identity: Identity | null = null

export function setApiIdentity(user: Identity | null) {
  identity = user
}

export async function restoreSession<T extends Identity>(session: T): Promise<T> {
  if (!backendUrl) return session
  setApiIdentity(session)
  const principal = await backendRequest<Omit<T, 'token'>>('/api/auth/me')
  return { ...principal, token: session.token } as T
}

export async function endSession() {
  if (backendUrl && identity?.token) {
    await backendRequest<void>('/api/auth/logout', 'POST')
  }
}

function storageKey(collection: Collection) {
  if (collection === 'sub-admins') return 'dairy-desk:v3:users'
  return `dairy-desk:v3:${collection}`
}

function read(collection: Collection): Record<string, any>[] {
  const saved = localStorage.getItem(storageKey(collection))
  if (saved) return JSON.parse(saved)
  const seed = seeds[collection].map((item) => ({ ...item }))
  localStorage.setItem(storageKey(collection), JSON.stringify(seed))
  return seed
}

function write(collection: Collection, rows: Record<string, any>[]) {
  localStorage.setItem(storageKey(collection), JSON.stringify(rows))
}

function routeFor(collection: Collection) {
  if (collection === 'users' || collection === 'branches' || collection === 'entries' || collection === 'sub-admins') return `/api/${collection}`
  return null
}

async function backendRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (!backendUrl) throw new Error('Backend URL is not configured')
  if (!identity?.token) throw new Error('Sign in is required to access the backend')
  const response = await fetch(`${backendUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${identity.token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || `Request failed (${response.status})`)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export async function authenticate(credentials: LoginCredentials) {
  if (backendUrl) {
    const response = await fetch(`${backendUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    })
    if (!response.ok) throw new Error(response.status === 401 ? 'Invalid email or password' : 'Unable to sign in')
    return response.json()
  }
  await new Promise((resolve) => setTimeout(resolve, 180))
  const account = read('users').find((user) =>
    (user.email === credentials.email || user.username === credentials.email)
    && user.password === credentials.password
    && user.status === 'Active')
  if (!account) throw new Error('Invalid email or password')
  const branch = read('branches').find((item) => item.id === account.branchId)
  const session = {
    ...account,
    branchName: branch?.name || account.branch || null,
    token: `demo-${crypto.randomUUID()}`,
  }
  return session
}

function scopedRows(collection: Collection, rows: Record<string, any>[]) {
  if (!identity) return []
  if (collection === 'sub-admins') return identity.role === 'ADMIN' ? rows.filter((row) => row.role === 'SUB_ADMIN') : []
  if (collection === 'users') {
    const userRows = rows.filter((row) => row.role === 'USER')
    if (identity.role === 'ADMIN') return userRows
    if (identity.role === 'SUB_ADMIN') return userRows.filter((row) => row.branchId === identity?.branchId)
    if (identity.role === 'USER') return userRows.filter((row) => row.id === identity?.id)
  }
  if (identity.role === 'ADMIN') return rows
  if (identity.role === 'SUB_ADMIN') {
    if (collection === 'branches') return rows.filter((row) => row.id === identity?.branchId)
    return rows.filter((row) => row.branchId === identity?.branchId)
  }
  if (identity.role === 'USER') {
    if (collection === 'users') return rows.filter((row) => row.id === identity?.id)
    if (collection === 'entries') return rows.filter((row) => row.userId === identity?.id)
    if (collection === 'milk') return rows.filter((row) => row.userId === identity?.id || row.farmerId === identity?.farmerId)
    return []
  }
  return []
}

function ensureCanWrite(collection: Collection) {
  if (!identity) throw new Error('Sign in is required')
  if (identity.role === 'USER') throw new Error('User accounts have read-only access')
  if (!['ADMIN', 'SUB_ADMIN'].includes(identity.role)) throw new Error('Access denied')
  if (identity.role === 'SUB_ADMIN' && !['users', 'entries'].includes(collection)) {
    throw new Error('Sub-Admins can only manage their branch users and daily entries')
  }
}

export const mockApi = {
  async get<T>(collection: Collection): Promise<T[]> {
    await new Promise((resolve) => setTimeout(resolve, 120))
    const route = routeFor(collection)
    if (backendUrl && route) return backendRequest<T[]>(route)
    if (collection === 'branches' && identity?.role === 'USER') {
      return read('branches').filter((branch) => branch.id === identity?.branchId) as T[]
    }
    return scopedRows(collection, read(collection)) as T[]
  },
  async post<T extends { id: string }>(collection: Collection, item: Omit<T, 'id'>): Promise<T> {
    ensureCanWrite(collection)
    const route = routeFor(collection)
    if (backendUrl && route) return backendRequest<T>(route, 'POST', item)
    const rows = read(collection)
    const prefix = collection === 'milk' ? 'M' : collection === 'farmers' ? 'F' : collection === 'products' ? 'P' : collection === 'users' ? 'USR' : collection === 'sub-admins' ? 'ADM' : collection === 'branches' ? 'BR_' : collection === 'entries' ? 'DE' : 'T'
    const next = prefix + String(rows.length + 1).padStart(3, '0')
    const normalizedItem = { ...item } as Record<string, any>
    if (typeof normalizedItem.userTypes === 'string') {
      normalizedItem.userTypes = normalizedItem.userTypes.split(',').map((value: string) => value.trim()).filter(Boolean)
    }
    if (collection === 'entries') {
      const branchId = identity?.role === 'SUB_ADMIN' ? identity.branchId : normalizedItem.branchId
      const linkedUser = read('users').find((candidate) => candidate.id === normalizedItem.userId && candidate.role === 'USER')
      if (!linkedUser || linkedUser.branchId !== branchId) throw new Error('Entry customer must belong to the selected branch')
    }
    if (collection === 'entries' && normalizedItem.quantity !== undefined && normalizedItem.rate !== undefined) {
      normalizedItem.totalAmount = Number(normalizedItem.quantity) * Number(normalizedItem.rate)
    }
    const created = {
      ...normalizedItem,
      id: next,
      ...(identity?.role === 'SUB_ADMIN' ? { branchId: identity.branchId } : {}),
      ...(collection === 'users' ? { role: 'USER', permissions: [] } : {}),
      ...(collection === 'sub-admins' ? { role: 'SUB_ADMIN' } : {}),
    } as T
    write(collection, [...rows, created])
    return created
  },
  async put<T extends { id: string }>(collection: Collection, id: string, item: Partial<T>): Promise<T> {
    ensureCanWrite(collection)
    const route = routeFor(collection)
    if (backendUrl && route) return backendRequest<T>(`${route}/${encodeURIComponent(id)}`, 'PUT', item)
    const normalizedItem = { ...item } as Record<string, any>
    if (typeof normalizedItem.userTypes === 'string') {
      normalizedItem.userTypes = normalizedItem.userTypes.split(',').map((value: string) => value.trim()).filter(Boolean)
    }
    const rows = read(collection)
    let updated: T | undefined
    const next = rows.map((row) => {
      if (row.id !== id) return row
      if (identity?.role === 'SUB_ADMIN' && row.branchId !== identity.branchId) throw new Error('Access denied for another branch')
      if (identity?.role === 'SUB_ADMIN' && collection === 'entries' && normalizedItem.userId) {
        const linkedUser = read('users').find((candidate) => candidate.id === normalizedItem.userId)
        if (linkedUser?.branchId !== identity.branchId) throw new Error('Entry customer must belong to your branch')
      }
      updated = { ...row, ...normalizedItem, ...(identity?.role === 'SUB_ADMIN' ? { branchId: identity.branchId } : {}) } as T
      const updatedRecord = updated as Record<string, any>
      if (collection === 'entries' && updatedRecord.quantity !== undefined && updatedRecord.rate !== undefined) {
        updatedRecord.totalAmount = Number(updatedRecord.quantity) * Number(updatedRecord.rate)
      }
      return updated
    })
    write(collection, next)
    if (!updated) throw new Error('Record not found')
    return updated
  },
  async delete(collection: Collection, id: string): Promise<void> {
    ensureCanWrite(collection)
    const route = routeFor(collection)
    if (backendUrl && route) return backendRequest<void>(`${route}/${encodeURIComponent(id)}`, 'DELETE')
    const rows = read(collection)
    const target = rows.find((row) => row.id === id)
    if (!target) throw new Error('Record not found')
    if (identity?.role === 'SUB_ADMIN' && target.branchId !== identity.branchId) throw new Error('Access denied for another branch')
    write(collection, rows.filter((row) => row.id !== id))
  },
  reset() {
    Object.keys(seeds).forEach((key) => localStorage.removeItem(storageKey(key as Collection)))
  },
}
