import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  Activity, BarChart3, Bell, Boxes, ClipboardList, ChevronDown, ChevronLeft, ChevronRight,
  Building2, CalendarDays, CircleDollarSign, Download, Edit3, LayoutDashboard, LogOut,
  Menu, Milk, Moon, Package, Plus, Printer, ReceiptText, Search, Settings, ShoppingCart, Sun, Trash2,
  TrendingUp, UserCog, Users, WalletCards, X
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { authenticate, endSession, mockApi, restoreSession, setApiIdentity } from './api'
import type { Collection } from './api'
import './App.css'

type Role = 'ADMIN' | 'SUB_ADMIN' | 'USER'
type RecordMap = Record<string, any>

const menu = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Daily Report', icon: CalendarDays },
  { label: 'My Transactions', icon: ReceiptText },
  { label: 'Daily Transactions', icon: ClipboardList },
  { label: 'Milk Collection', icon: Milk },
  { label: 'Farmers', icon: Users },
  { label: 'Products & Sales', icon: ShoppingCart },
  { label: 'Inventory', icon: Boxes },
  { label: 'Payments', icon: WalletCards },
  { label: 'Farmer Billing', icon: Printer },
  { label: 'Branches', icon: Building2 },
  { label: 'Sub-Admins', icon: UserCog },
  { label: 'Reports', icon: BarChart3 },
  { label: 'Users & Roles', icon: UserCog },
  { label: 'Settings', icon: Settings },
]

const chartData = [
  { name: 'Mon', milk: 420, sales: 28000 }, { name: 'Tue', milk: 480, sales: 32000 },
  { name: 'Wed', milk: 450, sales: 29000 }, { name: 'Thu', milk: 530, sales: 41000 },
  { name: 'Fri', milk: 510, sales: 38000 }, { name: 'Sat', milk: 580, sales: 46000 },
  { name: 'Sun', milk: 560, sales: 43000 },
]

const rupees = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n)
const todayDate = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const pageSlugs: Record<string,string> = {
  Dashboard:'dashboard', 'Daily Report':'daily-report', 'My Transactions':'my-transactions',
  'Daily Transactions':'daily-transactions', 'Milk Collection':'milk-collection', Farmers:'farmers',
  'Products & Sales':'products-sales', Inventory:'inventory', Payments:'payments',
  'Farmer Billing':'farmer-billing', Branches:'branches', 'Sub-Admins':'sub-admins',
  Reports:'reports', 'Users & Roles':'users-roles', Settings:'settings',
}
const slugPages = Object.fromEntries(Object.entries(pageSlugs).map(([label, slug]) => [slug, label])) as Record<string,string>
const defaultPage = (path: string) => slugPages[path.split('/').filter(Boolean).pop() || ''] || 'Dashboard'
const roleBase = (role: Role) => role === 'ADMIN' ? 'admin' : role === 'SUB_ADMIN' ? 'sub-admin' : 'user'
const pageRoles = (page: string): Role[] => {
  if (page === 'Dashboard' || page === 'Daily Report') return ['ADMIN','SUB_ADMIN','USER']
  if (page === 'Daily Transactions' || page === 'Users & Roles') return ['ADMIN','SUB_ADMIN']
  if (page === 'My Transactions') return ['USER']
  return ['ADMIN']
}

function ProtectedRoute({ role, allowedRoles, children }: { role: Role, allowedRoles: Role[], children: ReactNode }) {
  return allowedRoles.includes(role) ? children : null
}

function App() {
  const [session, setSession] = useState<any>(() => {
    const saved = localStorage.getItem('dairy-desk:v3:session')
    return saved ? JSON.parse(saved) : null
  })
  const [authReady, setAuthReady] = useState(!session)
  useEffect(() => {
    if (!session) return
    let active = true
    restoreSession(session).then((restored) => {
      if (!active) return
      setApiIdentity(restored)
      setSession(restored)
      setAuthReady(true)
    }).catch(() => {
      if (!active) return
      localStorage.removeItem('dairy-desk:v3:session')
      setApiIdentity(null)
      setSession(null)
      setAuthReady(true)
    })
    return () => { active = false }
  // Only restore the persisted session on initial mount; successful login already provides a fresh session.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!authReady) return <div className="loading-screen">Verifying your session...</div>
  if (!session) return <Login onLogin={(user) => {
    const safeUser = { ...user }
    delete safeUser.password
    const normalized = {
      ...safeUser,
      role: user.role === 'Admin' ? 'ADMIN' : user.role,
      branch: user.branchName || user.branch || null,
    }
    setApiIdentity(normalized)
    localStorage.setItem('dairy-desk:v3:session', JSON.stringify(normalized))
    setSession(normalized)
    setAuthReady(true)
  }} />
  return <Shell session={session} onLogout={() => {
    endSession().catch((error) => console.error('Unable to revoke session', error)).finally(() => {
      localStorage.removeItem('dairy-desk:v3:session')
      setApiIdentity(null)
      setSession(null)
    })
  }} />
}

function Login({ onLogin }: { onLogin: (user: any) => void }) {
  const [loginRole, setLoginRole] = useState<'ADMIN' | 'SUB_ADMIN' | 'USER'>('ADMIN')
  const [email, setEmail] = useState('admin@dairy.com')
  const [password, setPassword] = useState('admin123')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [demoBranch, setDemoBranch] = useState('ankalkhop')
  const [dark, setDark] = useState(() => localStorage.getItem('dairy-desk:theme') === 'dark')
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('dairy-desk:theme', dark ? 'dark' : 'light')
  }, [dark])

  async function submit(e: FormEvent) {
    e.preventDefault(); setLoading(true); setError('')
    try {
      const user = await authenticate({ email, password })
      if (user.role !== loginRole) throw new Error('Choose the matching login role tab for this account')
      setLoading(false)
      onLogin(user)
    } catch (loginError) {
      setLoading(false)
      setError(loginError instanceof Error ? loginError.message : 'Unable to sign in')
    }
  }
  const demo = loginRole === 'ADMIN'
    ? { email: 'admin@dairy.com', password: 'admin123' }
    : loginRole === 'SUB_ADMIN'
      ? { email: `${demoBranch}@dairy.com`, password: 'sub123' }
      : { email: 'user1@dairy.com', password: 'user123' }

  return (
    <main className="login-page">
      <button className="login-theme" type="button" onClick={() => setDark(!dark)} title="Toggle theme">
        {dark ? <Sun size={18}/> : <Moon size={18}/>}
      </button>
      <section className="login-art">
        <div className="brand-lockup"><div className="brand-mark"><Milk size={25}/></div><div><strong>Dairy Desk</strong><span>Management Suite</span></div></div>
        <div className="login-copy">
          <span className="eyebrow">SMART DAIRY OPERATIONS</span>
          <h1>Everything your dairy needs,<br/><em>working together.</em></h1>
          <p>Collect milk, manage farmers, track inventory and grow your dairy business from one connected workspace.</p>
          <div className="login-stats"><div><strong>2.4K</strong><span>Liters today</span></div><div><strong>186</strong><span>Active farmers</span></div><div><strong>98%</strong><span>On-time payments</span></div></div>
        </div>
        <div className="login-footer">Trusted dairy operations platform · 2026</div>
      </section>
      <section className="login-panel">
        <form className="login-card" onSubmit={submit}>
          <div className="mobile-brand"><Milk size={22}/><strong>Dairy Desk</strong></div>
          <h2>Welcome back</h2>
          <p>Sign in to manage your dairy operations</p>
          <div className="auth-tabs" role="tablist" aria-label="Login role">
            {([['ADMIN','Admin Login'],['SUB_ADMIN','Sub-Admin Branch Login'],['USER','User Login']] as const).map(([role,label]) =>
              <button type="button" role="tab" aria-selected={loginRole === role} className={loginRole === role ? 'active' : ''} key={role} onClick={() => {
                setLoginRole(role)
                if (role === 'SUB_ADMIN') setDemoBranch('ankalkhop')
                const next = role === 'ADMIN' ? { email: 'admin@dairy.com', password: 'admin123' } : role === 'SUB_ADMIN' ? { email: 'ankalkhop@dairy.com', password: 'sub123' } : { email: 'user1@dairy.com', password: 'user123' }
                setEmail(next.email); setPassword(next.password); setError('')
              }}>{label}</button>
            )}
          </div>
          <label>Email address<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label>Password<div className="password-field"><input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required /><button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Hide' : 'Show'}</button></div></label>
          <div className="login-options"><label><input type="checkbox"/> Remember me</label><button type="button">Forgot password?</button></div>
          {error && <div className="form-error">{error}</div>}
          <button className="primary login-button" disabled={loading}>{loading ? 'Signing in...' : 'Sign in'} {!loading && <ChevronRight size={17}/>}</button>
          <div className="role-hint">
            {loginRole === 'SUB_ADMIN' && <select className="demo-select" aria-label="Demo branch" value={demoBranch} onChange={(event) => setDemoBranch(event.target.value)}>{['ankalkhop','vitthalnagar','santgaon','malibag','chopdiwadi'].map((branch) => <option key={branch} value={branch}>{branch}</option>)}</select>}
            {loginRole === 'USER' && <select className="demo-select" aria-label="Demo customer" value={email} onChange={(event) => setEmail(event.target.value)}>{Array.from({length:10},(_,index)=><option key={index} value={`user${index+1}@dairy.com`}>user{index+1}@dairy.com</option>)}</select>}
            <span>Demo: {demo.email}</span>
            <button type="button" onClick={() => { setEmail(demo.email); setPassword(demo.password) }}>Fill credentials</button>
          </div>
        </form>
      </section>
    </main>
  )
}

function Shell({ session, onLogout }: { session: any, onLogout: () => void }) {
  const [page, setPage] = useState(() => defaultPage(window.location.pathname))
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [dark, setDark] = useState(() => localStorage.getItem('dairy-desk:theme') === 'dark')
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('dairy-desk:theme', dark ? 'dark' : 'light')
  }, [dark])
  const role = session.role as Role
  const allowed = role === 'ADMIN'
    ? menu.map((m) => m.label)
    : role === 'SUB_ADMIN'
      ? ['Dashboard', 'Daily Report', 'Users & Roles', 'Daily Transactions']
      : ['Dashboard', 'Daily Report', 'My Transactions']
  const visibleMenu = menu.filter((m) => allowed.includes(m.label))
  const activePage = pageRoles(page).includes(role) ? page : 'Dashboard'
  useEffect(() => {
    const handlePopState = () => setPage(defaultPage(window.location.pathname))
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])
  useEffect(() => {
    if (!pageRoles(page).includes(role)) {
      window.history.replaceState({}, '', `/${roleBase(role)}/dashboard`)
      return
    }
    const path = `/${roleBase(role)}/${pageSlugs[activePage] || 'dashboard'}`
    if (window.location.pathname !== path) window.history.pushState({}, '', path)
  }, [page, role, activePage])

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}/>}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand"><div className="brand-mark"><Milk size={23}/></div><div><strong>Dairy Desk</strong><span>Management Suite</span></div></div>
        <nav>
          <span className="nav-label">WORKSPACE</span>
          {visibleMenu.map((item) => {
            const Icon = item.icon
            return <button key={item.label} className={activePage === item.label ? 'active' : ''} onClick={() => { setPage(item.label); setSidebarOpen(false) }}><Icon size={19}/><span>{item.label}</span>{item.label === 'Milk Collection' && <b>12</b>}</button>
          })}
        </nav>
        <div className="sidebar-user">
          <div className="avatar">{session.name.split(' ').map((n: string) => n[0]).slice(0,2).join('')}</div>
          <div><strong>{session.name}</strong><span>{session.role.replace('_', ' ')}</span></div>
          <button className="logout-button" onClick={onLogout} title="Sign out" aria-label="Sign out">
            <LogOut size={16}/><span>Sign out</span>
          </button>
        </div>
      </aside>
      <section className="main-area">
        <header className="topbar">
          <button className="icon-button menu-toggle" onClick={() => setSidebarOpen(true)}><Menu size={20}/></button>
          <div className="top-search"><Search size={18}/><input placeholder="Search farmers, milk records..." value={search} onChange={(e) => setSearch(e.target.value)}/><kbd>⌘ K</kbd></div>
          <div className="top-actions"><button className="icon-button" onClick={() => setDark(!dark)} title={dark ? 'Switch to light mode' : 'Switch to dark mode'}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button><button className="icon-button"><Bell size={19}/><i/></button><div className="top-profile"><div className="avatar small">{session.name.split(' ').map((n: string) => n[0]).slice(0,2).join('')}</div><div><strong>{session.name}</strong><span>{session.role}</span></div><ChevronDown size={15}/></div></div>
        </header>
        <main className="content">
          <ProtectedRoute role={role} allowedRoles={pageRoles(activePage)}><>
          {activePage === 'Dashboard' && (role === 'USER' ? <UserDashboard session={session}/> : role === 'SUB_ADMIN' ? <BranchDashboard session={session}/> : <Dashboard />)}
          {activePage === 'Daily Report' && (role === 'USER' ? <UserDailyReport session={session}/> : role === 'SUB_ADMIN' ? <BranchDailyReport session={session}/> : <ReportsPage />)}
          {activePage === 'My Transactions' && role === 'USER' && <UserTransactions session={session}/>}
          {activePage === 'Daily Transactions' && role === 'SUB_ADMIN' && <BranchTransactions session={session}/>}
          {activePage === 'Daily Transactions' && role === 'ADMIN' && <CrudPage title="All Branch Daily Entries" subtitle="Manage transactions across all branches" collection="entries" search={search} filterBranches fields={[
            ['userId','Customer ID','text'],['branchId','Branch ID','text'],['date','Date','date'],['shift','Shift','select',['MORNING','EVENING','N/A']],['transactionType','Transaction type','select',['MILK_SUPPLIED','MILK_PURCHASED','CATTLE_FEED_BAG']],['quantity','Quantity / Bags','number'],['rate','Rate','number']
          ]}/>}
          {activePage === 'Milk Collection' && role === 'ADMIN' && <CrudPage title="Milk Collection" subtitle="Daily collection and quality records" collection="milk" search={search} fields={[
            ['date','Date','date'],['farmer','Farmer','text'],['shift','Shift','select', ['Morning','Evening']],['quantity','Quantity (L)','number'],['fat','Fat (%)','number'],['snf','SNF (%)','number'],['rate','Rate','number']
          ]} />}
          {activePage === 'Farmers' && role === 'ADMIN' && <CrudPage title="Farmer Management" subtitle="Maintain farmer profiles and balances" collection="farmers" search={search} fields={[
            ['name','Farmer name','text'],['phone','Phone','tel'],['village','Village','text'],['address','Address','text'],['bank','Bank','text'],['balance','Outstanding balance','number'],['status','Status','select',['Active','Inactive']]
          ]} />}
          {activePage === 'Products & Sales' && role === 'ADMIN' && <CrudPage title="Products & Sales" subtitle="Products, pricing and farmer purchases" collection="products" search={search} fields={[
            ['name','Product name','text'],['category','Category','text'],['unit','Unit','text'],['price','Price','number'],['stock','Stock quantity','number'],['reorder','Reorder level','number']
          ]} />}
          {activePage === 'Inventory' && role === 'ADMIN' && <InventoryPage />}
          {activePage === 'Payments' && role === 'ADMIN' && <PaymentsPage />}
          {activePage === 'Farmer Billing' && role === 'ADMIN' && <FarmerBillingPage />}
          {activePage === 'Reports' && role === 'ADMIN' && <ReportsPage />}
          {activePage === 'Branches' && role === 'ADMIN' && <CrudPage title="Branch Management" subtitle="Five village branches and assigned staff" collection="branches" search={search} fields={[
            ['name','Branch name','text'],['location','Location','text']
          ]} />}
          {activePage === 'Sub-Admins' && role === 'ADMIN' && <CrudPage title="Sub-Admin Accounts" subtitle="Branch login accounts" collection="sub-admins" search={search} fields={[
            ['name','Full name','text'],['email','Email','email'],['password','Password','text'],['branchId','Branch ID','select',['BR_01','BR_02','BR_03','BR_04','BR_05']]
          ]}/>}
          {activePage === 'Users & Roles' && <CrudPage title={role === 'SUB_ADMIN' ? 'Branch Customers' : 'Users & Roles'} subtitle={role === 'SUB_ADMIN' ? `${session.branch} customer accounts` : 'Accounts and role permissions'} collection="users" scope={role === 'SUB_ADMIN' ? session.branchId : undefined} scopeField="branchId" search={search} fields={
            role === 'SUB_ADMIN'
              ? [['name','Full name','text'],['email','Email','email'],['password','Password','text'],['phone','Phone','tel'],['userTypes','User types (comma-separated)','text'],['status','Status','select',['Active','Inactive']]]
              : [              ['name','Full name','text'],['email','Email','email'],['password','Password','text'],['phone','Phone','tel'],['branchId','Branch ID','select',['BR_01','BR_02','BR_03','BR_04','BR_05']],['userTypes','User types (comma-separated)','text'],['status','Status','select',['Active','Inactive']]]
          } />}
          {activePage === 'Settings' && role === 'ADMIN' && <SettingsPage />}
          </></ProtectedRoute>
        </main>
      </section>
    </div>
  )
}

function Dashboard() {
  const [farmers, setFarmers] = useState<any[]>([])
  const [milk, setMilk] = useState<any[]>([])
  const [products, setProducts] = useState<any[]>([])
  useEffect(() => {
    Promise.all([mockApi.get<any>('farmers'), mockApi.get<any>('milk'), mockApi.get<any>('products')]).then(([f,m,p]) => { setFarmers(f); setMilk(m); setProducts(p) })
  }, [])
  const milkTotal = milk.filter((m) => m.date === todayDate()).reduce((s,m) => s + Number(m.quantity), 0)
  const stats = [
    { label: 'Milk collected today', value: `${milkTotal.toFixed(1)} L`, change: '+8.2%', icon: Milk, tone: 'green' },
    { label: 'Milk collection amount', value: rupees(milk.reduce((s,m) => s + Number(m.amount), 0)), change: '+12.5%', icon: CircleDollarSign, tone: 'blue' },
    { label: 'Registered farmers', value: String(farmers.length + 180), change: '+5 new', icon: Users, tone: 'purple' },
    { label: 'Pending farmer payments', value: rupees(farmers.filter((f) => f.balance > 0).reduce((s,f) => s + f.balance,0)), change: 'Needs review', icon: WalletCards, tone: 'orange' },
  ]
  return (
    <>
      <div className="page-heading"><div><h1>Good morning, Rajesh</h1><p>Here is what is happening with your dairy today.</p></div><button className="primary"><Download size={16}/> Export report</button></div>
      <div className="stats-grid">{stats.map((s) => { const Icon=s.icon; return <article className="stat-card" key={s.label}><div className={`stat-icon ${s.tone}`}><Icon size={21}/></div><div className="stat-main"><span>{s.label}</span><strong>{s.value}</strong><small className={s.tone === 'orange' ? 'warn' : ''}><TrendingUp size={13}/>{s.change}</small></div></article>})}</div>
      <div className="dashboard-grid">
        <article className="panel chart-panel"><div className="panel-header"><div><h3>Milk Collection</h3><p>Liters collected this week</p></div><button className="select-button">This week <ChevronDown size={14}/></button></div><div className="chart-summary"><strong>{chartData.reduce((s,d) => s+d.milk,0)} L</strong><span><TrendingUp size={14}/> 8.2% vs last week</span></div><ResponsiveContainer width="100%" height={225}><AreaChart data={chartData}><defs><linearGradient id="milkFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1f9d75" stopOpacity={0.25}/><stop offset="100%" stopColor="#1f9d75" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf0ed"/><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fontSize:12,fill:'#8a918c'}}/><YAxis axisLine={false} tickLine={false} tick={{fontSize:12,fill:'#8a918c'}}/><Tooltip/><Area type="monotone" dataKey="milk" stroke="#168b67" strokeWidth={3} fill="url(#milkFill)"/></AreaChart></ResponsiveContainer></article>
        <article className="panel stock-panel"><div className="panel-header"><div><h3>Inventory overview</h3><p>Stock status by item</p></div><button className="icon-button"><ChevronRight size={17}/></button></div><div className="stock-content"><div className="donut"><ResponsiveContainer width="100%" height={170}><PieChart><Pie data={[{name:'Healthy',value:82},{name:'Low',value:18}]} innerRadius={58} outerRadius={72} dataKey="value" startAngle={90} endAngle={-270}><path/></Pie></PieChart></ResponsiveContainer><div><strong>82%</strong><span>Healthy</span></div></div><div className="stock-legend"><div><i className="green-dot"/><span>In stock</span><strong>{products.filter(p=>p.stock>p.reorder).length}</strong></div><div><i className="orange-dot"/><span>Low stock</span><strong>{products.filter(p=>p.stock<=p.reorder).length}</strong></div><div><i className="red-dot"/><span>Out of stock</span><strong>0</strong></div></div></div></article>
      </div>
      <div className="bottom-grid">
        <article className="panel recent-panel"><div className="panel-header"><div><h3>Recent milk collections</h3><p>Latest entries from collection points</p></div><button className="link-button">View all <ChevronRight size={14}/></button></div><CollectionPreview rows={milk.slice(0,5)}/></article>
        <article className="panel alerts-panel"><div className="panel-header"><div><h3>Low stock alerts</h3><p>Items requiring replenishment</p></div><span className="alert-count">{products.filter(p=>p.stock<=p.reorder).length}</span></div>{products.filter(p=>p.stock<=p.reorder).slice(0,3).map(p=><div className="alert-row" key={p.id}><div className="alert-icon"><Package size={17}/></div><div><strong>{p.name}</strong><span>{p.stock} {p.unit}s left</span></div><button>Restock</button></div>)}</article>
      </div>
    </>
  )
}

function CollectionPreview({ rows }: { rows: any[] }) {
  return <div className="table-wrap"><table><thead><tr><th>Farmer</th><th>Shift</th><th>Quantity</th><th>Fat / SNF</th><th>Amount</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><div className="farmer-cell"><div className="avatar tiny">{r.farmer?.split(' ').map((n:string)=>n[0]).join('').slice(0,2)}</div><strong>{r.farmer}</strong></div></td><td><span className={`shift ${r.shift?.toLowerCase()}`}>{r.shift}</span></td><td>{r.quantity} L</td><td>{r.fat}% / {r.snf}%</td><td><strong>{rupees(r.amount)}</strong></td></tr>)}</tbody></table></div>
}

function UserDashboard({ session }: { session: any }) {
  const [profile, setProfile] = useState<any>(session)
  const [entries, setEntries] = useState<any[]>([])
  useEffect(() => {
    Promise.all([mockApi.get<any>('users'), mockApi.get<any>('entries')]).then(([users, dailyEntries]) => {
      setProfile(users.find((row) => row.id === session.id) || session)
      setEntries(dailyEntries)
    })
  }, [session])
  const today = new Date().toISOString().slice(0, 10)
  const daily = entries.filter((row) => row.date === today)
  const quantity = daily.filter((row) => row.transactionType !== 'CATTLE_FEED_BAG')
    .reduce((sum, row) => sum + Number(row.quantity), 0)
  const amount = daily.reduce((sum, row) => sum + Number(row.totalAmount), 0)
  return <>
    <div className="page-heading"><div><h1>Welcome, {profile.name}</h1><p>Your personal dairy profile and activity</p></div></div>
    <div className="branch-banner"><div className="branch-banner-icon"><Building2 size={22}/></div><div><span>Assigned branch</span><strong>{profile.branchName || session.branch}</strong></div><span className="privacy-badge">Private view</span></div>
    <article className="panel profile-card"><div className="avatar">{profile.name?.split(' ').map((part:string)=>part[0]).slice(0,2).join('')}</div><div><span>Personal profile</span><strong>{profile.name}</strong><small>{profile.email} · {profile.phone}</small></div><div><span>Customer categories</span><strong>{(profile.userTypes || []).join(', ') || 'Customer'}</strong></div></article>
    <div className="stats-grid">
      <article className="stat-card"><div className="stat-icon green"><Milk size={21}/></div><div className="stat-main"><span>Today&apos;s milk</span><strong>{quantity.toFixed(1)} L</strong></div></article>
      <article className="stat-card"><div className="stat-icon blue"><CircleDollarSign size={21}/></div><div className="stat-main"><span>Today&apos;s amount</span><strong>{rupees(amount)}</strong></div></article>
      <article className="stat-card"><div className="stat-icon orange"><WalletCards size={21}/></div><div className="stat-main"><span>Today&apos;s feed bags</span><strong>{daily.filter((row)=>row.transactionType==='CATTLE_FEED_BAG').reduce((sum,row)=>sum+Number(row.quantity),0)}</strong></div></article>
      <article className="stat-card"><div className="stat-icon purple"><ReceiptText size={21}/></div><div className="stat-main"><span>My activities</span><strong>{entries.length}</strong></div></article>
    </div>
    <article className="panel data-panel"><div className="panel-header"><div><h3>Today&apos;s daily report</h3><p>{today}</p></div><span className="status active">View only</span></div><div className="table-wrap"><table><thead><tr><th>Shift</th><th>Transaction</th><th>Quantity / Bags</th><th>Rate</th><th>Amount</th></tr></thead><tbody>{daily.map((row)=><tr key={row.id}><td><span className={`shift ${row.shift.toLowerCase()}`}>{row.shift}</span></td><td>{row.transactionType.replaceAll('_',' ')}</td><td>{row.quantity}</td><td>{rupees(row.rate)}</td><td><strong>{rupees(row.totalAmount)}</strong></td></tr>)}</tbody></table></div></article>
  </>
}

function UserDailyReport({ session }: { session: any }) {
  const [rows, setRows] = useState<any[]>([])
  const [date, setDate] = useState(todayDate)
  useEffect(() => {
    mockApi.get<any>('entries').then(setRows)
  }, [session])
  const filtered = date ? rows.filter((row) => row.date === date) : rows
  const quantity = filtered.filter((row) => row.transactionType !== 'CATTLE_FEED_BAG')
    .reduce((sum, row) => sum + Number(row.quantity), 0)
  const amount = filtered.reduce((sum, row) => sum + Number(row.totalAmount), 0)
  return <>
    <div className="page-heading"><div><h1>My Daily Milk Report</h1><p>{session.branch} · Read-only records</p></div></div>
    <article className="panel data-panel">
      <div className="data-toolbar"><label className="daily-date">Report date<input type="date" value={date} onChange={(event) => setDate(event.target.value)}/></label><span className="status active">My records only</span></div>
      <div className="billing-summary"><div><span>Milk quantity</span><strong>{quantity.toFixed(1)} L</strong></div><div><span>Total amount</span><strong>{rupees(amount)}</strong></div><div><span>Morning / Evening entries</span><strong>{filtered.length}</strong></div></div>
      <div className="table-wrap"><table><thead><tr><th>Date</th><th>Shift</th><th>Transaction</th><th>Quantity / Bags</th><th>Fat / SNF</th><th>Rate</th><th>Amount</th></tr></thead><tbody>{filtered.map((row)=><tr key={row.id}><td>{row.date}</td><td><span className={`shift ${row.shift.toLowerCase()}`}>{row.shift}</span></td><td>{row.transactionType.replaceAll('_',' ')}</td><td>{row.quantity}</td><td>{row.fat ? `${row.fat}% / ${row.snf}%` : '—'}</td><td>{rupees(row.rate)}</td><td><strong>{rupees(row.totalAmount)}</strong></td></tr>)}</tbody></table></div>
    </article>
  </>
}

function UserTransactions({ session }: { session: any }) {
  const [rows, setRows] = useState<any[]>([])
  useEffect(() => {
    mockApi.get<any>('entries').then(setRows)
  }, [session])
  return <>
    <div className="page-heading"><div><h1>My Transactions</h1><p>{session.branch} · Personal payment activity</p></div></div>
    <article className="panel data-panel"><div className="table-wrap"><table><thead><tr><th>Reference</th><th>Date</th><th>Shift</th><th>Transaction</th><th>Quantity</th><th>Amount</th></tr></thead><tbody>{rows.map((row)=><tr key={row.id}><td><strong>{row.id}</strong></td><td>{row.date}</td><td>{row.shift}</td><td>{row.transactionType.replaceAll('_',' ')}</td><td>{row.quantity}</td><td><strong>{rupees(row.totalAmount)}</strong></td></tr>)}</tbody></table></div></article>
  </>
}

function BranchDashboard({ session }: { session: any }) {
  const [users, setUsers] = useState<any[]>([])
  const [entries, setEntries] = useState<any[]>([])
  useEffect(() => {
    Promise.all([mockApi.get<any>('users'), mockApi.get<any>('entries')]).then(([allUsers, allEntries]) => {
      setUsers(allUsers.filter((row) => row.role === 'USER' && row.branchId === session.branchId))
      setEntries(allEntries.filter((row) => row.branchId === session.branchId))
    })
  }, [session])
  const today = entries.filter((row) => row.date === todayDate())
  const milkSupplied = today.filter((row) => row.transactionType === 'MILK_SUPPLIED').reduce((sum,row) => sum + Number(row.quantity),0)
  const milkPurchased = today.filter((row) => row.transactionType === 'MILK_PURCHASED').reduce((sum,row) => sum + Number(row.quantity),0)
  return <>
    <div className="page-heading"><div><h1>{session.branch} Branch</h1><p>Sub-Admin branch dashboard · Branch data only</p></div></div>
    <div className="branch-banner"><div className="branch-banner-icon"><Building2 size={22}/></div><div><span>Managed branch</span><strong>{session.branch}</strong></div><span className="privacy-badge">Branch isolated</span></div>
    <div className="stats-grid"><article className="stat-card"><div className="stat-icon purple"><Users size={21}/></div><div className="stat-main"><span>Branch customers</span><strong>{users.length}</strong></div></article><article className="stat-card"><div className="stat-icon green"><Milk size={21}/></div><div className="stat-main"><span>Milk supplied today</span><strong>{milkSupplied.toFixed(1)} L</strong></div></article><article className="stat-card"><div className="stat-icon blue"><Milk size={21}/></div><div className="stat-main"><span>Milk purchased today</span><strong>{milkPurchased.toFixed(1)} L</strong></div></article><article className="stat-card"><div className="stat-icon orange"><ReceiptText size={21}/></div><div className="stat-main"><span>Today&apos;s transactions</span><strong>{today.length}</strong></div></article></div>
  </>
}

function BranchDailyReport({ session }: { session: any }) {
  const [entries, setEntries] = useState<any[]>([])
  const [users, setUsers] = useState<any[]>([])
  useEffect(() => {
    Promise.all([mockApi.get<any>('entries'),mockApi.get<any>('users')]).then(([allEntries,allUsers])=>{
      setEntries(allEntries.filter((row)=>row.branchId===session.branchId))
      setUsers(allUsers.filter((row)=>row.branchId===session.branchId))
    })
  }, [session])
  return <><div className="page-heading"><div><h1>{session.branch} Daily Report</h1><p>Branch transactions only</p></div></div><article className="panel data-panel"><div className="table-wrap"><table><thead><tr><th>User</th><th>Date</th><th>Transaction</th><th>Shift</th><th>Quantity</th><th>Amount</th></tr></thead><tbody>{entries.map((row)=><tr key={row.id}><td><strong>{users.find((u)=>u.id===row.userId)?.name || row.userId}</strong></td><td>{row.date}</td><td>{row.transactionType.replaceAll('_',' ')}</td><td>{row.shift}</td><td>{row.quantity}</td><td><strong>{rupees(row.totalAmount)}</strong></td></tr>)}</tbody></table></div></article></>
}

function BranchTransactions({ session }: { session: any }) {
  return <CrudPage title="Daily Transactions" subtitle={`${session.branch} branch entries`} collection="entries" scope={session.branchId} scopeField="branchId" search="" fields={[
    ['userId','Customer ID','text'],['date','Date','date'],['shift','Shift','select',['MORNING','EVENING','N/A']],['transactionType','Transaction type','select',['MILK_SUPPLIED','MILK_PURCHASED','CATTLE_FEED_BAG']],['quantity','Quantity / Bags','number'],['fat','Fat (%)','number'],['snf','SNF (%)','number'],['rate','Rate','number'],['totalAmount','Total amount','number']
  ]}/>
}

type Field = [string, string, string, string[]?]

function CrudPage({ title, subtitle, collection, fields, search, scope, scopeField, filterBranches = false }: { title:string, subtitle:string, collection:Collection, fields:Field[], search:string, scope?:string, scopeField?:string, filterBranches?:boolean }) {
  const [rows, setRows] = useState<RecordMap[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<RecordMap|null>(null)
  const [toast, setToast] = useState('')
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [tableSearch, setTableSearch] = useState('')
  const [branchFilter, setBranchFilter] = useState('all')
  const [branchOptions, setBranchOptions] = useState<RecordMap[]>([])
  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { setRows(await mockApi.get(collection)) }
    catch (loadError) { setError(loadError instanceof Error ? loadError.message : 'Unable to load records') }
    finally { setLoading(false) }
  }, [collection])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (filterBranches) mockApi.get<RecordMap>('branches').then(setBranchOptions)
  }, [filterBranches])
  const scopedRows = useMemo(() => scope && scopeField ? rows.filter((row) => row[scopeField] === scope) : rows, [rows, scope, scopeField])
  const filtered = useMemo(() => scopedRows.filter((row) =>
    (!filterBranches || branchFilter === 'all' || row.branchId === branchFilter)
    && Object.values(row).join(' ').toLowerCase().includes(`${search} ${tableSearch}`.trim().toLowerCase())
  ), [scopedRows, search, tableSearch, filterBranches, branchFilter])
  const perPage = 6
  const paged = filtered.slice((page-1)*perPage,page*perPage)
  async function save(data: RecordMap) {
    if (scope && scopeField) data[scopeField] = scope
    if (scope && collection === 'users') {
      data.role = 'USER'
      data.permissions = []
      const branchNames: Record<string,string> = {
        BR_01:'Ankalkhop', BR_02:'Vitthalnagar', BR_03:'Santgaon', BR_04:'Malibag', BR_05:'Chopdiwadi',
      }
      data.branch = branchNames[scope] || data.branch
    }
    if (collection === 'users') {
      data.role = 'USER'
      data.permissions = []
    }
    if (collection === 'sub-admins') data.role = 'SUB_ADMIN'
    if (collection === 'entries' && data.transactionType === 'CATTLE_FEED_BAG') data.shift = 'N/A'
    if (collection === 'entries') data.totalAmount = Number(data.quantity) * Number(data.rate)
    try {
      if (editing) await mockApi.put(collection, editing.id, data)
      else await mockApi.post(collection, data)
      await load(); setModal(false); setEditing(null); setToast(editing ? 'Record updated successfully' : 'Record added successfully')
      setTimeout(() => setToast(''), 2600)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save record')
    }
  }
  async function remove(row: RecordMap) {
    if (!confirm(`Delete ${row.name || row.farmer || row.id}?`)) return
    try {
      await mockApi.delete(collection,row.id); await load(); setToast('Record deleted')
      setTimeout(() => setToast(''),2600)
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Unable to delete record')
    }
  }
  const visibleFields = fields.slice(0,5)
  return <>
    <div className="page-heading"><div><h1>{title}</h1><p>{subtitle}</p></div><div className="heading-actions"><button className="secondary"><Download size={16}/> Export</button><button className="primary" onClick={() => {setEditing(null);setModal(true)}}><Plus size={17}/> Add new</button></div></div>
    <article className="panel data-panel"><div className="data-toolbar"><div className="data-search"><Search size={16}/><input placeholder={`Search ${title.toLowerCase()}...`} value={tableSearch} onChange={(event)=>setTableSearch(event.target.value)}/></div>{filterBranches && <select className="branch-filter" value={branchFilter} onChange={(event)=>{setBranchFilter(event.target.value);setPage(1)}}><option value="all">All branches</option>{branchOptions.map((branch)=><option value={branch.id} key={branch.id}>{branch.name}</option>)}</select>}<button className="filter-button">Filters <span>2</span></button></div>
    {error && <div className="crud-error" role="alert">{error}</div>}
    {loading ? <div className="loading">Loading records...</div> : <div className="table-wrap"><table><thead><tr>{visibleFields.map((f)=><th key={f[0]}>{f[1]}</th>)}<th>Status</th><th className="action-col">Actions</th></tr></thead><tbody>{paged.map((r)=><tr key={r.id}>{visibleFields.map((f)=><td key={f[0]}>{r[f[0]] === undefined ? '—' : f[1].includes('balance') ? rupees(Number(r[f[0]])) : f[1].includes('Price') || f[1].includes('Rate') ? rupees(Number(r[f[0]])) : Array.isArray(r[f[0]]) ? r[f[0]].join(', ') : r[f[0]]}</td>)}<td><span className={`status ${String(r.status || 'Active').toLowerCase().replace(' ','-')}`}>{r.status || 'Active'}</span></td><td><div className="row-actions"><button title="Edit" onClick={()=>{setEditing(r);setModal(true)}}><Edit3 size={15}/></button><button title="Delete" className="danger" onClick={()=>remove(r)}><Trash2 size={15}/></button></div></td></tr>)}</tbody></table></div>}
    <div className="pagination"><span>Showing {paged.length ? (page-1)*perPage+1 : 0}-{Math.min(page*perPage,filtered.length)} of {filtered.length}</span><div><button disabled={page===1} onClick={()=>setPage(page-1)}><ChevronLeft size={16}/></button><button className="active">{page}</button><button disabled={page*perPage>=filtered.length} onClick={()=>setPage(page+1)}><ChevronRight size={16}/></button></div></div>
    </article>
    {modal && <RecordModal title={editing ? `Edit ${title}` : `Add ${title}`} fields={fields} initial={editing || {}} onClose={()=>{setModal(false);setEditing(null)}} onSave={save}/>}
    {toast && <div className="toast"><span>✓</span>{toast}</div>}
  </>
}

function RecordModal({title,fields,initial,onClose,onSave}:{title:string,fields:Field[],initial:RecordMap,onClose:()=>void,onSave:(data:RecordMap)=>void}) {
  const [data,setData]=useState<RecordMap>(initial)
  function submit(e:FormEvent){
    e.preventDefault()
    const submitted = { ...data }
    if (initial.id && !submitted.password) delete submitted.password
    onSave(submitted)
  }
  return <div className="modal-backdrop" onMouseDown={(e)=>{if(e.target===e.currentTarget)onClose()}}><form className="modal" onSubmit={submit}><div className="modal-header"><div><h3>{title}</h3><p>Enter the required information below</p></div><button type="button" onClick={onClose}><X size={18}/></button></div>  <div className="form-grid">{fields.map(f=>f[2]==='select'?<label key={f[0]}>{f[1]}<select value={data[f[0]]||f[3]?.[0]||''} onChange={e=>setData({...data,[f[0]]:e.target.value})}>{f[3]?.map(v=><option key={v}>{v}</option>)}</select></label>:<label key={f[0]}>{f[1]}<input type={f[2]} value={data[f[0]]||''} onChange={e=>setData({...data,[f[0]]:f[2]==='number'?Number(e.target.value):e.target.value})} required={f[0] !== 'password' || !initial.id}/></label>)}</div><div className="modal-footer"><button type="button" className="secondary" onClick={onClose}>Cancel</button><button type="submit" className="primary">Save record</button></div></form></div>
}

function InventoryPage() {
  const [rows,setRows]=useState<any[]>([])
  useEffect(()=>{mockApi.get<any>('products').then(setRows)},[])
  return <><div className="page-heading"><div><h1>Inventory & Stock</h1><p>Track stock movements and replenishment</p></div><button className="primary"><Plus size={16}/> Stock entry</button></div><div className="stats-grid compact"><article className="stat-card"><div className="stat-icon green"><Boxes size={21}/></div><div className="stat-main"><span>Total inventory value</span><strong>{rupees(rows.reduce((s,r)=>s+r.stock*r.price,0))}</strong></div></article><article className="stat-card"><div className="stat-icon orange"><Package size={21}/></div><div className="stat-main"><span>Low stock items</span><strong>{rows.filter(r=>r.stock<=r.reorder).length}</strong></div></article><article className="stat-card"><div className="stat-icon blue"><Activity size={21}/></div><div className="stat-main"><span>Stock categories</span><strong>{new Set(rows.map(r=>r.category)).size}</strong></div></article></div><article className="panel data-panel"><div className="table-wrap"><table><thead><tr><th>Item</th><th>Category</th><th>Available</th><th>Reorder level</th><th>Unit value</th><th>Status</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><strong>{r.name}</strong></td><td>{r.category}</td><td>{r.stock} {r.unit}s</td><td>{r.reorder}</td><td>{rupees(r.price)}</td><td><span className={`status ${r.stock<=r.reorder?'low':'active'}`}>{r.stock<=r.reorder?'Low stock':'In stock'}</span></td></tr>)}</tbody></table></div></article></>
}

function PaymentsPage() {
  const [rows,setRows]=useState<any[]>([])
  useEffect(()=>{mockApi.get<any>('transactions').then(setRows)},[])
  return <><div className="page-heading"><div><h1>Payments & Transactions</h1><p>Income, expenses and outstanding balances</p></div><button className="primary"><Plus size={16}/> Add transaction</button></div><article className="panel data-panel"><div className="table-wrap"><table><thead><tr><th>Reference</th><th>Type</th><th>Party</th><th>Description</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><strong>{r.id}</strong></td><td>{r.type}</td><td>{r.party}</td><td>{r.description}</td><td>{r.date}</td><td><strong>{rupees(r.amount)}</strong></td><td><span className={`status ${r.status.toLowerCase()}`}>{r.status}</span></td></tr>)}</tbody></table></div></article></>
}

function FarmerBillingPage() {
  const [farmers, setFarmers] = useState<any[]>([])
  const [milk, setMilk] = useState<any[]>([])
  const [farmerId, setFarmerId] = useState('all')
  const [period, setPeriod] = useState('30')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  useEffect(() => {
    Promise.all([mockApi.get<any>('farmers'), mockApi.get<any>('milk')])
      .then(([farmerRows, milkRows]) => { setFarmers(farmerRows); setMilk(milkRows) })
  }, [])

  const filtered = useMemo(() => {
    let rows = farmerId === 'all' ? [...milk] : milk.filter((row) => row.farmerId === farmerId)
    if (fromDate) rows = rows.filter((row) => row.date >= fromDate)
    if (toDate) rows = rows.filter((row) => row.date <= toDate)
    if (!fromDate && !toDate && period !== 'all') {
      const newest = milk.reduce((max, row) => row.date > max ? row.date : max, '2020-01-01')
      const start = new Date(`${newest}T00:00:00`)
      start.setDate(start.getDate() - (Number(period) - 1))
      rows = rows.filter((row) => new Date(`${row.date}T00:00:00`) >= start)
    }
    return rows
  }, [farmerId, period, fromDate, toDate, milk])

  const quantity = filtered.reduce((sum, row) => sum + Number(row.quantity), 0)
  const amount = filtered.reduce((sum, row) => sum + Number(row.amount), 0)
  const selectedFarmer = farmers.find((farmer) => farmer.id === farmerId)

  function printBill() {
    const title = farmerId === 'all' ? 'All Farmers - Milk Bill' : `${selectedFarmer?.name || 'Farmer'} - Milk Bill`
    const periodLabel = fromDate || toDate
      ? `${fromDate || 'Start'} to ${toDate || 'Present'}`
      : period === 'all' ? 'All available dates' : `Last ${period} days`
    const rows = filtered.map((row) => `
      <tr><td>${row.date}</td><td>${row.shift}</td><td>${row.quantity.toFixed(1)} L</td><td>${row.fat}%</td><td>${row.snf}%</td><td>${rupees(row.amount)}</td></tr>
    `).join('')
    const printWindow = window.open('', '_blank', 'width=900,height=700')
    if (!printWindow) return
    printWindow.document.write(`<!doctype html><html><head><title>${title}</title><style>
      body{font-family:Arial,sans-serif;padding:32px;color:#17221d}.header{display:flex;justify-content:space-between;border-bottom:2px solid #168b67;padding-bottom:16px}.header h1{margin:0;font-size:22px}.header p{margin:5px 0;color:#68736d}.summary{display:flex;gap:12px;margin:20px 0}.summary div{flex:1;border:1px solid #dfe5e1;padding:12px}.summary strong{display:block;font-size:20px;margin-top:4px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #dfe5e1;padding:9px;text-align:left;font-size:12px}th{background:#edf7f3}.footer{margin-top:28px;text-align:center;color:#778178;font-size:11px}@media print{button{display:none}}</style></head><body>
      <button onclick="window.print()">Print Bill</button><div class="header"><div><h1>Shree Krishna Dairy</h1><p>Meerut, Uttar Pradesh</p></div><div><h1>${title}</h1><p>${periodLabel}</p></div></div>
      <div class="summary"><div>Total quantity<strong>${quantity.toFixed(1)} L</strong></div><div>Total amount<strong>${rupees(amount)}</strong></div><div>Records<strong>${filtered.length}</strong></div></div>
      <table><thead><tr><th>Date</th><th>Shift</th><th>Quantity</th><th>Fat</th><th>SNF</th><th>Amount</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No records found</td></tr>'}</tbody></table>
      <div class="footer">Printed on ${new Date().toLocaleString('en-IN')} | Dairy Desk Management Suite</div></body></html>`)
    printWindow.document.close()
  }

  return <>
    <div className="page-heading"><div><h1>Farmer Milk Billing</h1><p>Generate date-wise farmer bills for printing</p></div><button className="primary" onClick={printBill}><Printer size={16}/> Print bill</button></div>
    <article className="panel billing-panel">
      <div className="billing-filters">
        <label>Farmer<select value={farmerId} onChange={(event) => setFarmerId(event.target.value)}><option value="all">All Farmers</option>{farmers.map((farmer) => <option key={farmer.id} value={farmer.id}>{farmer.name} ({farmer.id})</option>)}</select></label>
        <label>Period<select value={period} onChange={(event) => { setPeriod(event.target.value); setFromDate(''); setToDate('') }}><option value="10">Last 10 days</option><option value="15">Last 15 days</option><option value="30">Last 30 days</option><option value="60">Last 60 days</option><option value="90">Last 90 days</option><option value="all">All available</option></select></label>
        <label>From date<input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)}/></label>
        <label>To date<input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)}/></label>
      </div>
      <div className="billing-summary"><div><span>Total milk</span><strong>{quantity.toFixed(1)} L</strong></div><div><span>Bill amount</span><strong>{rupees(amount)}</strong></div><div><span>Collection entries</span><strong>{filtered.length}</strong></div></div>
      <div className="table-wrap"><table><thead><tr><th>Date</th><th>Farmer</th><th>Shift</th><th>Quantity</th><th>Fat / SNF</th><th>Rate</th><th>Amount</th></tr></thead><tbody>{filtered.map((row) => <tr key={row.id}><td>{row.date}</td><td><strong>{row.farmer}</strong></td><td><span className={`shift ${row.shift.toLowerCase()}`}>{row.shift}</span></td><td>{row.quantity} L</td><td>{row.fat}% / {row.snf}%</td><td>{rupees(row.rate)}</td><td><strong>{rupees(row.amount)}</strong></td></tr>)}</tbody></table></div>
    </article>
  </>
}

function ReportsPage() {
  return <><div className="page-heading"><div><h1>Reports & Analytics</h1><p>Generate operational and financial reports</p></div><div className="heading-actions"><button className="secondary">This month <ChevronDown size={14}/></button><button className="primary"><Download size={16}/> Export report</button></div></div><div className="report-grid">{[
    ['Daily Milk Collection','Collection by date, shift and farmer',Milk],['Farmer Payment','Settlements and outstanding balances',Users],
    ['Product Sales','Sales and category performance',ShoppingCart],['Inventory Valuation','Stock, movements and reorder needs',Boxes],
    ['Income & Expense','Financial position and cash flow',CircleDollarSign],['Monthly Summary','Monthly operational performance',BarChart3]
  ].map(([title,desc,Icon]:any)=><article className="report-card" key={title}><div className="report-icon"><Icon size={21}/></div><h3>{title}</h3><p>{desc}</p><button>View report <ChevronRight size={15}/></button></article>)}</div></>
}

function SettingsPage() {
  return <><div className="page-heading"><div><h1>Application Settings</h1><p>Configure dairy operations and preferences</p></div></div><article className="panel settings-panel"><div className="settings-nav"><button className="active">General</button><button>Milk rates</button><button>Notifications</button><button>Backup</button></div><div className="settings-form"><h3>General information</h3><div className="form-grid"><label>Dairy name<input defaultValue="Shree Krishna Dairy"/></label><label>Owner name<input defaultValue="Rajesh Sharma"/></label><label>Phone<input defaultValue="+91 98765 43210"/></label><label>Location<input defaultValue="Meerut, Uttar Pradesh"/></label></div><button className="primary">Save changes</button></div></article></>
}

export default App
