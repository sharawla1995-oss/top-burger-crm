import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createClient } from '@supabase/supabase-js'
import './style.css'

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://lifpfejumzadoxntxpwe.supabase.co',
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_8LOckEXWxnomU_V9Yvgi9g_bUvtw61e'
)
const labels = {pending:'لم يتم الاتصال', contacted:'تم الاتصال', no_answer:'لم يرد', callback:'إعادة اتصال', not_interested:'غير مهتم', converted:'تم الطلب'}
const normalizePhone = value => String(value||'').replace(/\D/g,'')
function App() {
  const [session,setSession] = useState(null), [profile,setProfile] = useState(null)
  const [loading,setLoading] = useState(true), [busy,setBusy] = useState(false)
  const [installPrompt,setInstallPrompt] = useState(null), [appInstalled,setAppInstalled] = useState(false)
  const [error,setError] = useState(''), [notice,setNotice] = useState('')
  const [customers,setCustomers] = useState([]), [customerTotal,setCustomerTotal] = useState(0), [customersLoading,setCustomersLoading] = useState(false), [customersHasMore,setCustomersHasMore] = useState(false), [assignments,setAssignments] = useState([]), [employees,setEmployees] = useState([]), [followups,setFollowups] = useState([])
  const [search,setSearch] = useState(''), [tab,setTab] = useState('home')
  const [email,setEmail] = useState(''), [password,setPassword] = useState('')
  const [newEmployeeName,setNewEmployeeName] = useState(''), [newEmployeeEmail,setNewEmployeeEmail] = useState(''), [newEmployeePassword,setNewEmployeePassword] = useState(''), [newEmployeeBranch,setNewEmployeeBranch] = useState('العشرين')
  const [file,setFile] = useState(null), fileInputRef = useRef(null), [importResult,setImportResult] = useState(null), [importBranch,setImportBranch] = useState('العشرين')
  const [assignBranch,setAssignBranch] = useState('العشرين'), [assignEmployee,setAssignEmployee] = useState(''), [assignDate,setAssignDate] = useState(new Date().toISOString().slice(0,10)), [callQuota,setCallQuota] = useState(30), [chosenCustomers,setChosenCustomers] = useState([]), [assignmentStats,setAssignmentStats] = useState({total:0,assigned:0,remaining:0})
  const [selected,setSelected] = useState(null), [outcome,setOutcome] = useState('answered')
  const [feedback,setFeedback] = useState(''), [nextAt,setNextAt] = useState('')
  const [blockedPhones,setBlockedPhones] = useState([]), [blockPhoneInput,setBlockPhoneInput] = useState(''), [blockReason,setBlockReason] = useState('')
  const [reassignEmployee,setReassignEmployee] = useState(''), [selectedNoAnswer,setSelectedNoAnswer] = useState([])
  const [feedbackEmployee,setFeedbackEmployee] = useState('all'), [feedbackOutcome,setFeedbackOutcome] = useState('all'), [feedbackBranch,setFeedbackBranch] = useState('all'), [feedbackFrom,setFeedbackFrom] = useState(''), [feedbackTo,setFeedbackTo] = useState(''), [feedbackSearch,setFeedbackSearch] = useState('')
  const [managerEmployeeFilter,setManagerEmployeeFilter] = useState('all'), [performanceFrom,setPerformanceFrom] = useState(''), [performanceTo,setPerformanceTo] = useState('')
  const isAdmin = profile?.role === 'admin'

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
    setAppInstalled(standalone)
    const onInstallPrompt = event => { event.preventDefault(); setInstallPrompt(event) }
    const onInstalled = () => { setAppInstalled(true); setInstallPrompt(null) }
    window.addEventListener('beforeinstallprompt', onInstallPrompt)
    window.addEventListener('appinstalled', onInstalled)
    if ('serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(err => console.warn('PWA service worker registration failed', err))
    return () => {
      window.removeEventListener('beforeinstallprompt', onInstallPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])
  async function installApp() {
    if (!installPrompt) return
    await installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }
  useEffect(() => {
    supabase.auth.getSession().then(({data}) => { setSession(data.session); if (!data.session) setLoading(false) })
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_e,s) => { setSession(s); if(!s){setProfile(null);setCustomers([]);setAssignments([]);setLoading(false)} })
    return () => subscription.unsubscribe()
  },[])
  useEffect(() => { if(session) loadData() },[session])
  useEffect(() => {
    if (!session || profile?.role !== 'admin' || !['feedback','performance'].includes(tab)) return
    let cancelled = false
    ;(async () => {
      const allAssignments=[]
      for(let from=0;;from+=1000){
        const {data,error}=await supabase.from('daily_assignments').select('*, customers(*)').order('assigned_date',{ascending:false}).range(from,from+999)
        if(error){if(!cancelled)setError('تعذر تحميل سجل التكليفات: '+error.message);break}
        allAssignments.push(...(data||[]))
        if(!data||data.length<1000)break
      }
      if(!cancelled)setAssignments(allAssignments)
      const all=[]
      for(let from=0;;from+=1000){
        const {data,error}=await supabase.from('followups').select('*').order('created_at',{ascending:false}).range(from,from+999)
        if(error){if(!cancelled)setError('تعذر تحميل سجل الفيدباك: '+error.message);break}
        all.push(...(data||[]))
        if(!data||data.length<1000)break
      }
      if(!cancelled)setFollowups(all)
    })()
    return () => { cancelled=true }
  },[session,profile,tab])

  async function loadData() {
    setLoading(true); setError('')
    const {data:userData,error:userErr} = await supabase.from('profiles').select('*').eq('id',session.user.id).single()
    if(userErr){setError('تعذر تحميل بيانات الحساب: '+userErr.message);setLoading(false);return}
    setProfile(userData)
    const {count:customerCount,error:countError}=await supabase.from('customers').select('id',{count:'exact',head:true})
    if(countError)setError('تعذر حساب إجمالي العملاء: '+countError.message);else setCustomerTotal(customerCount||0)
    const {data:firstCustomers,error:customersError}=await supabase.from('customers').select('*').order('created_at',{ascending:false}).range(0,99)
    if(customersError)setError('تعذر تحميل أول 100 عميل: '+customersError.message)
    else{setCustomers(firstCustomers||[]);setCustomersHasMore((firstCustomers||[]).length<(customerCount||0))}
    if(userData.role==='admin'){
      const {data:es,error:ee}=await supabase.from('profiles').select('id,full_name,role,active').eq('role','employee').eq('active',true).order('full_name')
      if(ee) setError('تعذر تحميل الموظفين: '+ee.message); else setEmployees(es||[])
      const {data:bs,error:be}=await supabase.from('blocked_phones').select('*').order('created_at',{ascending:false})
      if(be) setError('تعذر تحميل قائمة الأرقام المحظورة: '+be.message); else setBlockedPhones(bs||[])
    }
    const allAssignments=[]
    for(let from=0;;from+=1000){const {data:as,error:ae}=await supabase.from('daily_assignments').select('*, customers(*)').neq('status','removed').order('assigned_date',{ascending:false}).range(from,from+999);if(ae){setError('تعذر تحميل المهام: '+ae.message);break}allAssignments.push(...(as||[]));if(!as||as.length<1000)break}
    setAssignments(allAssignments)
    setLoading(false)
  }
  async function login(e){e.preventDefault();setBusy(true);setError('');const {error}=await supabase.auth.signInWithPassword({email,password});if(error)setError(error.message);setBusy(false)}
  async function logout(){setError('');setBusy(true);try{const {data,error:sessionError}=await supabase.auth.getSession();if(sessionError)throw sessionError;if(!data.session){setSession(null);setProfile(null);setCustomers([]);setAssignments([]);setLoading(false);setNotice('تم تسجيل الخروج من هذا الجهاز.');return}const {error}=await supabase.auth.signOut({scope:'local'});if(error){if(/session missing/i.test(error.message)){setSession(null);setProfile(null);setCustomers([]);setAssignments([]);setLoading(false);setNotice('تم إنهاء الجلسة المحلية على هذا الجهاز.')}else throw error}}catch(err){setError('تعذر تسجيل الخروج: '+(err?.message||String(err)))}finally{setBusy(false)}}
  async function createEmployee(e){
    e.preventDefault()
    setBusy(true);setError('');setNotice('')
    const {data,error}=await supabase.functions.invoke('create-employee',{body:{full_name:newEmployeeName,email:newEmployeeEmail,password:newEmployeePassword,branch:newEmployeeBranch}})
    if(error){setError('تعذر إنشاء الموظف: '+(data?.error||error.message))}
    else if(data?.error){setError('تعذر إنشاء الموظف: '+data.error)}
    else{
      setNotice('تم إنشاء حساب الموظف '+data.employee.full_name+' بنجاح. يقدر يدخل بالإيميل وكلمة المرور.')
      setNewEmployeeName('');setNewEmployeeEmail('');setNewEmployeePassword('')
      await loadData()
    }
    setBusy(false)
  }
  const visibleCustomers = useMemo(()=>customers.filter(c=>[c.name,c.phone,c.address,c.area].filter(Boolean).join(' ').toLowerCase().includes(search.toLowerCase())),[customers,search])
  async function loadMoreCustomers(){
    if(customersLoading||!customersHasMore)return
    setCustomersLoading(true)
    const from=customers.length
    const {data,error}=await supabase.from('customers').select('*').order('created_at',{ascending:false}).range(from,from+99)
    if(error)setError('تعذر تحميل المزيد من العملاء: '+error.message)
    else{const next=data||[];setCustomers(prev=>[...prev,...next]);setCustomersHasMore(from+next.length<customerTotal)}
    setCustomersLoading(false)
  }
  const myTasks = assignments.filter(a=>a.employee_id===session?.user?.id && a.status!=='removed')
  const noAnswerTasks = assignments.filter(a=>a.status==='no_answer' && a.employee_id!==reassignEmployee && !blockedPhones.some(b=>b.normalized_phone===normalizePhone(a.customers?.phone)))
  const pendingTasks = myTasks.filter(a=>a.status==='pending').sort((a,b)=>String(a.assigned_date).localeCompare(String(b.assigned_date))||Number(a.id)-Number(b.id))
  const currentTask = pendingTasks[0] || null
  const managerTaskList = assignments.filter(a=>(managerEmployeeFilter==='all'||a.employee_id===managerEmployeeFilter)&&a.status!=='removed').sort((a,b)=>String(b.assigned_date).localeCompare(String(a.assigned_date)))
  const performanceStats = employees.map(emp=>{
    const empAssignments=assignments.filter(a=>a.employee_id===emp.id&&a.status!=='removed'&&(!performanceFrom||a.assigned_date>=performanceFrom)&&(!performanceTo||a.assigned_date<=performanceTo))
    const empCalls=followups.filter(f=>f.employee_id===emp.id&&(!performanceFrom||String(f.created_at).slice(0,10)>=performanceFrom)&&(!performanceTo||String(f.created_at).slice(0,10)<=performanceTo))
    const noAnswer=empCalls.filter(f=>f.outcome==='no_answer').length
    const converted=empCalls.filter(f=>f.outcome==='converted').length
    const interested=empCalls.filter(f=>['positive','callback'].includes(f.outcome)).length
    const responded=empCalls.length-noAnswer
    return {...emp,totalAssigned:empAssignments.length,calls:empCalls.length,noAnswer,responded,interested,converted,responseRate:empCalls.length?Math.round(responded/empCalls.length*100):0,conversionRate:empCalls.length?Math.round(converted/empCalls.length*100):0}
  })
  const filteredFollowups = followups.filter(f=>{
    const task=assignments.find(a=>a.id===f.assignment_id), customer=task?.customers||{}
    const employeeOk=feedbackEmployee==='all'||f.employee_id===feedbackEmployee
    const outcomeOk=feedbackOutcome==='all'||f.outcome===feedbackOutcome
    const branchOk=feedbackBranch==='all'||customer.branch===feedbackBranch
    const date=String(f.created_at||'').slice(0,10)
    const fromOk=!feedbackFrom||date>=feedbackFrom, toOk=!feedbackTo||date<=feedbackTo
    const searchOk=!feedbackSearch||[customer.name,customer.phone,f.feedback].filter(Boolean).join(' ').toLowerCase().includes(feedbackSearch.toLowerCase())
    return employeeOk&&outcomeOk&&branchOk&&fromOk&&toOk&&searchOk
  })
  async function refreshAssignmentStats(){
    const {count:total,error:totalError}=await supabase.from('customers').select('id',{count:'exact',head:true}).eq('branch',assignBranch)
    const {count:assigned,error:assignedError}=await supabase.from('daily_assignments').select('id, customers!inner(branch)',{count:'exact',head:true}).eq('assigned_date',assignDate).eq('customers.branch',assignBranch)
    if(totalError||assignedError){setError('تعذر حساب أعداد التوزيع: '+(totalError||assignedError).message);return}
    const a=assigned||0,t=total||0
    setAssignmentStats({total:t,assigned:a,remaining:Math.max(0,t-a)})
  }
  useEffect(()=>{if(session&&isAdmin)refreshAssignmentStats()},[session,isAdmin,assignBranch,assignDate])
  async function assignCustomers(){
    if(!assignEmployee || !chosenCustomers.length){setError('اختار الموظف والعملاء الأول.');return}
    setBusy(true);setError('');setNotice('')
    const {data:blockedRows,error:blockedError}=await supabase.from('blocked_phones').select('normalized_phone')
    if(blockedError){setError('تعذر التحقق من قائمة الحظر: '+blockedError.message);setBusy(false);return}
    const {data:chosenRows,error:chosenError}=await supabase.from('customers').select('id,phone').in('id',chosenCustomers)
    if(chosenError){setError('تعذر التحقق من العملاء المختارين: '+chosenError.message);setBusy(false);return}
    const blockedSet=new Set((blockedRows||[]).map(x=>x.normalized_phone))
    const safeIds=(chosenRows||[]).filter(x=>!blockedSet.has(normalizePhone(x.phone))).map(x=>x.id)
    if(!safeIds.length){setError('كل الأرقام المختارة محظورة.');setBusy(false);return}
    const {data:existing,error:existingError}=await supabase.from('daily_assignments').select('id,customer_id,status').eq('assigned_date',assignDate).in('customer_id',safeIds)
    if(existingError){setError('تعذر التحقق من المهام السابقة: '+existingError.message);setBusy(false);return}
    const activeIds=new Set((existing||[]).filter(x=>x.status!=='removed').map(x=>x.customer_id))
    const removedRows=(existing||[]).filter(x=>x.status==='removed'&&safeIds.includes(x.customer_id))
    const reusableIds=new Set(removedRows.map(x=>x.customer_id))
    const idsToInsert=safeIds.filter(id=>!activeIds.has(id)&&!reusableIds.has(id))
    let writeError=null
    if(removedRows.length){const {error}=await supabase.from('daily_assignments').update({employee_id:assignEmployee,assigned_by:session.user.id,status:'pending'}).in('id',removedRows.map(x=>x.id));writeError=error}
    if(!writeError&&idsToInsert.length){const rows=idsToInsert.map(customer_id=>({customer_id,employee_id:assignEmployee,assigned_by:session.user.id,assigned_date:assignDate,status:'pending'}));const {error}=await supabase.from('daily_assignments').insert(rows);writeError=error}
    if(writeError)setError('تعذر توزيع العملاء: '+writeError.message)
    else{const assignedNow=idsToInsert.length+removedRows.length;setNotice('تم توزيع '+assignedNow+' عميل جديد. تم تخطي '+activeIds.size+' عميل مسند بالفعل في نفس اليوم، بدون تكرار.');setChosenCustomers([]);await loadData();await refreshAssignmentStats()}
    setBusy(false)
  }
  async function randomAssignCustomers(){
    if(!assignEmployee){setError('اختار الموظف الأول.');return}
    if(!Number.isInteger(Number(callQuota))||Number(callQuota)<1){setError('اكتب عدد مكالمات صحيح.');return}
    setBusy(true);setError('');setNotice('')
    try{
      const blockedSet=new Set(blockedPhones.map(x=>x.normalized_phone))
      const allCustomers=[]
      for(let from=0;;from+=1000){
        const {data,error}=await supabase.from('customers').select('id,phone').eq('branch',assignBranch).range(from,from+999)
        if(error)throw error
        allCustomers.push(...(data||[]))
        if(!data||data.length<1000)break
      }
      const employeeHistory=new Set()
      for(let from=0;;from+=1000){
        const {data,error}=await supabase.from('daily_assignments').select('customer_id').eq('employee_id',assignEmployee).neq('status','removed').range(from,from+999)
        if(error)throw error
        ;(data||[]).forEach(x=>employeeHistory.add(x.customer_id))
        if(!data||data.length<1000)break
      }
      const todayAssigned=new Set()
      for(let from=0;;from+=1000){
        const {data,error}=await supabase.from('daily_assignments').select('customer_id').eq('assigned_date',assignDate).neq('status','removed').range(from,from+999)
        if(error)throw error
        ;(data||[]).forEach(x=>todayAssigned.add(x.customer_id))
        if(!data||data.length<1000)break
      }
      const eligible=allCustomers.filter(x=>!employeeHistory.has(x.id)&&!todayAssigned.has(x.id)&&!blockedSet.has(normalizePhone(x.phone)))
      for(let i=eligible.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[eligible[i],eligible[j]]=[eligible[j],eligible[i]]}
      const chosen=eligible.slice(0,Number(callQuota))
      if(!chosen.length){setNotice('الموظف خلّص كل أرقام الفرع المتاحة له، ومفيش أرقام جديدة بدون تكرار.');setBusy(false);return}
      const chosenIds=chosen.map(x=>x.id)
      const {data:existing,error:existingError}=await supabase.from('daily_assignments').select('id,customer_id,status').eq('assigned_date',assignDate).in('customer_id',chosenIds)
      if(existingError)throw existingError
      const removedRows=(existing||[]).filter(x=>x.status==='removed')
      const reusableIds=new Set(removedRows.map(x=>x.customer_id))
      const idsToInsert=chosenIds.filter(id=>!reusableIds.has(id))
      if(removedRows.length){const {error}=await supabase.from('daily_assignments').update({employee_id:assignEmployee,assigned_by:session.user.id,status:'pending'}).in('id',removedRows.map(x=>x.id));if(error)throw error}
      if(idsToInsert.length){const rows=idsToInsert.map(customer_id=>({customer_id,employee_id:assignEmployee,assigned_by:session.user.id,assigned_date:assignDate,status:'pending'}));const {error}=await supabase.from('daily_assignments').insert(rows);if(error)throw error}
      setNotice('تم إسناد '+(idsToInsert.length+removedRows.length)+' رقم جديد للموظف، بدون تكرار أي عميل سبق إسناده له.')
      await loadData();await refreshAssignmentStats()
    }catch(e){setError('تعذر التوزيع التلقائي: '+e.message)}
    setBusy(false)
  }
  async function importExcel(){
    if(!file)return
    setBusy(true);setError('');setNotice('');setImportResult(null)
    try {
      const data = await file.arrayBuffer()
      const XLSX = await import('xlsx')
      const wb = XLSX.read(data)
      if(!wb.SheetNames?.length) throw new Error('الملف لا يحتوي على ورقة بيانات قابلة للقراءة.')
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:''})
      if(!rows.length) throw new Error('الورقة الأولى فارغة أو لا تحتوي على صفوف بيانات.')
      const mapped = rows.map(r=>{
        const get = (...keys)=>{for(const k of keys){const found=Object.keys(r).find(x=>x.trim().toLowerCase()===k.toLowerCase());if(found && r[found]!== '')return String(r[found]).trim()}return ''}
        return {name:get('name','الاسم','اسم العميل','customer_name','cust_name'),phone:get('phone','الهاتف','رقم الهاتف','موبايل','mobile','رقم التليفون','cust_phone','customer_phone'),address:get('address','العنوان','cust_address'),area:get('area','المنطقة'),building:get('building','المبنى'),feature:get('feature','ملاحظات'),previous_count:Number(get('previous_count','عدد الطلبات','prev')||0),branch:get('branch','الفرع')||importBranch}
      }).filter(r=>r.phone)
      if(!mapped.length) throw new Error('لم أجد عمود هاتف مفهوم. سمّ العمود phone أو رقم الهاتف.')
      const {data:result,error} = await supabase.rpc('import_customers',{rows:mapped,source_file:file.name})
      if(error) throw error
      const res=Array.isArray(result)?result[0]:result
      if(!res || typeof res!=='object') throw new Error('تم الاتصال بقاعدة البيانات لكن لم يصل ملخص الاستيراد بشكل مفهوم.')
      setImportResult({...res,inserted:res.inserted_rows??res.inserted??res.new_count??0,duplicates:res.duplicate_rows??res.duplicates??res.duplicate_count??0,invalid:res.invalid_rows??res.invalid??res.invalid_count??0,total:res.total_rows??mapped.length})
      setNotice('اكتمل الاستيراد. لم يتم إسناد أي عميل تلقائيًا.');await loadData()
    } catch(e){setError(e.message||'حدث خطأ أثناء الاستيراد')}
    setBusy(false)
  }
  async function reassignNoAnswer(){
    if(!reassignEmployee || !selectedNoAnswer.length){setError('اختار الموظف الجديد والعملاء اللي مردوش.');return}
    setBusy(true);setError('');setNotice('')
    const {error}=await supabase.from('daily_assignments').update({employee_id:reassignEmployee,status:'pending',assigned_by:session.user.id}).in('id',selectedNoAnswer)
    if(error)setError('تعذر إعادة الإسناد: '+error.message)
    else{setNotice('تم نقل '+selectedNoAnswer.length+' عميل للموظف الجديد، وسيظهروا له كمكالمات جديدة.');setSelectedNoAnswer([]);await loadData()}
    setBusy(false)
  }
  async function removeAssignment(id){
    if(!window.confirm('إزالة هذا الرقم من قائمة الموظف؟ سجل المكالمات والفيدباك سيظل محفوظًا.'))return
    setBusy(true);setError('');setNotice('')
    const {error}=await supabase.from('daily_assignments').update({status:'removed'}).eq('id',id)
    if(error)setError('تعذر إزالة الرقم: '+error.message)
    else{setNotice('تمت إزالة الرقم من قائمة الموظف مع الاحتفاظ بسجل المكالمات.');await loadData()}
    setBusy(false)
  }
  async function addBlockedPhone(e){
    e.preventDefault()
    const normalized=normalizePhone(blockPhoneInput)
    if(normalized.length<7){setError('اكتب رقم هاتف صحيح.');return}
    setBusy(true);setError('');setNotice('')
    const {error}=await supabase.from('blocked_phones').insert({normalized_phone:normalized,phone_display:blockPhoneInput.trim(),reason:blockReason.trim()||null,created_by:session.user.id})
    if(error)setError(error.code==='23505'?'الرقم موجود بالفعل في قائمة الحظر.':'تعذر حظر الرقم: '+error.message)
    else{setNotice('تم حظر الرقم، ولن يظهر لأي موظف أو يدخل في التوزيع.');setBlockPhoneInput('');setBlockReason('');await loadData()}
    setBusy(false)
  }
  async function removeBlockedPhone(phone){
    setBusy(true);setError('');setNotice('')
    const {error}=await supabase.from('blocked_phones').delete().eq('normalized_phone',phone)
    if(error)setError('تعذر إلغاء الحظر: '+error.message)
    else{setNotice('تم إلغاء حظر الرقم.');await loadData()}
    setBusy(false)
  }
  async function saveFollowup(){
    if(!selected)return
    if(!feedback.trim()){setError('اكتب ملخص المكالمة في خانة Feedback قبل الانتقال للرقم التالي.');return}
    setBusy(true);setError('')
    const task=selected
    const {error:e1}=await supabase.from('followups').insert({assignment_id:task.id,employee_id:session.user.id,outcome,feedback,next_contact_at:nextAt?new Date(nextAt).toISOString():null})
    const status=outcome==='no_answer'?'no_answer':outcome==='callback'?'callback':outcome==='not_interested'?'not_interested':outcome==='converted'?'converted':'contacted'
    const {error:e2}=await supabase.from('daily_assignments').update({status}).eq('id',task.id)
    if(e1||e2)setError((e1||e2).message);else{setNotice('تم حفظ نتيجة المكالمة');setSelected(null);setFeedback('');setNextAt('');await loadData()}
    setBusy(false)
  }
  if(loading) return <main className="center"><div className="loader"/>جاري تحميل النظام...</main>
  if(!session) return <main className="login-wrap"><div className="brand"><div className="logo">TB</div><h1>TOP BURGER</h1><p>إدارة ومتابعة العملاء</p></div>{!appInstalled&&<div className="install-card"><p>لتثبيت TOP BURGER على أندرويد: افتح قائمة Chrome ⋮ ثم اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</p>{installPrompt&&<button type="button" onClick={installApp}>تثبيت TOP BURGER الآن</button>}</div>}<form className="panel login" onSubmit={login}><h2>تسجيل الدخول</h2><label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="name@example.com"/></label><label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="••••••••"/></label><button disabled={busy}>{busy?'جاري الدخول...':'دخول'}</button>{error&&<p className="error">{error}</p>}<small>حسابات الموظفين ينشئها مدير النظام.</small></form></main>
  return <main className="app">
    <header className="topbar"><div><b>TOP BURGER</b><small>{profile?.full_name||session.user.email} · {isAdmin?'مدير النظام':'موظف'}</small></div><button className="ghost" onClick={logout}>خروج</button></header>
    {(error||notice)&&<div className={error?'alert':'notice'}>{error||notice}<button onClick={()=>{setError('');setNotice('')}}>×</button></div>}
    {isAdmin ? <>
      <section className="welcome"><span>لوحة الإدارة</span><h1>أهلاً بيك 👋</h1><p>متابعة العملاء وأداء فريق العمل</p></section>
      
      <nav className="tabs"><button className={tab==='home'?'active':''} onClick={()=>setTab('home')}>الرئيسية</button><button className={tab==='customers'?'active':''} onClick={()=>setTab('customers')}>العملاء</button><button className={tab==='employees'?'active':''} onClick={()=>setTab('employees')}>إضافة موظف</button><button className={tab==='import'?'active':''} onClick={()=>setTab('import')}>استيراد Excel</button><button className={tab==='assign'?'active':''} onClick={()=>setTab('assign')}>توزيع العملاء</button><button className={tab==='noanswer'?'active':''} onClick={()=>setTab('noanswer')}>لم يردوا</button><button className={tab==='blocked'?'active':''} onClick={()=>setTab('blocked')}>حظر الأرقام</button><button className={tab==='feedback'?'active':''} onClick={()=>setTab('feedback')}>الفيدباك</button><button className={tab==='manage'?'active':''} onClick={()=>setTab('manage')}>إدارة الأرقام</button><button className={tab==='performance'?'active':''} onClick={()=>setTab('performance')}>تحليل الأداء</button></nav>
      {tab==='employees' ? <section className="panel"><h2>إضافة موظف جديد</h2><p className="muted">أنشئ حساب دخول للموظف من هنا. سيتم تفعيل الحساب مباشرة.</p><form onSubmit={createEmployee}><label>اسم الموظف<input value={newEmployeeName} onChange={e=>setNewEmployeeName(e.target.value)} placeholder="اسم الموظف" required minLength="2"/></label><label>البريد الإلكتروني<input type="email" value={newEmployeeEmail} onChange={e=>setNewEmployeeEmail(e.target.value)} placeholder="employee@example.com" required/></label><label>كلمة المرور<input type="password" value={newEmployeePassword} onChange={e=>setNewEmployeePassword(e.target.value)} placeholder="8 أحرف على الأقل" minLength="8" required autoComplete="new-password"/></label><label>الفرع<select value={newEmployeeBranch} onChange={e=>setNewEmployeeBranch(e.target.value)}><option value="العشرين">العشرين</option><option value="الدقي">الدقي</option><option value="كل الفروع">كل الفروع</option></select></label><button disabled={busy}>{busy?'جاري إنشاء الحساب...':'إنشاء حساب الموظف'}</button></form><h3>الموظفون النشطون ({employees.length})</h3><div className="list">{employees.map(emp=><article className="customer" key={emp.id}><div className="grow"><b>{emp.full_name}</b><small>{emp.branch||'كل الفروع'}</small></div><span className="pill">نشط</span></article>)}</div></section> : tab==='performance' ? <section className="panel performance-panel"><h2>تحليل أداء الموظفين</h2><p className="muted">الأرقام محسوبة من سجل التكليفات ونتائج المكالمات المسجلة.</p><div className="feedback-filters"><label>من تاريخ<input type="date" value={performanceFrom} onChange={e=>setPerformanceFrom(e.target.value)}/></label><label>إلى تاريخ<input type="date" value={performanceTo} onChange={e=>setPerformanceTo(e.target.value)}/></label></div><div className="performance-list">{performanceStats.map(emp=><article className="performance-card" key={emp.id}><div className="performance-title"><b>{emp.full_name}</b><span className="pill">{emp.branch||'كل الفروع'}</span></div><div className="performance-grid"><div><strong>{emp.totalAssigned}</strong><small>أرقام مسندة</small></div><div><strong>{emp.calls}</strong><small>مكالمات مسجلة</small></div><div><strong>{emp.responded}</strong><small>ردوا</small></div><div><strong>{emp.noAnswer}</strong><small>لم يردوا</small></div><div><strong>{emp.interested}</strong><small>مهتم / متابعة</small></div><div><strong>{emp.converted}</strong><small>طلبات محولة</small></div></div><div className="rate-row"><span>نسبة الرد <b>{emp.responseRate}%</b></span><div className="rate-track"><i style={{width:emp.responseRate+'%'}}/></div><span>نسبة التحويل <b>{emp.conversionRate}%</b></span><div className="rate-track conversion"><i style={{width:emp.conversionRate+'%'}}/></div></div></article>)}{!performanceStats.length&&<div className="empty">لا يوجد موظفون نشطون.</div>}</div></section> : tab==='manage' ? <section className="panel"><h2>إدارة أرقام الموظفين</h2><p className="muted">تقدر تشيل أي رقم من قائمة الموظف. بيانات العميل وسجل المكالمات والـ Feedback مش هيتحذفوا.</p><label>تصفية حسب الموظف<select value={managerEmployeeFilter} onChange={e=>setManagerEmployeeFilter(e.target.value)}><option value="all">كل الموظفين</option>{employees.map(emp=><option key={emp.id} value={emp.id}>{emp.full_name}</option>)}</select></label><div className="list">{managerTaskList.map(a=><article className="customer manager-task" key={a.id}><div className="grow"><b>{a.customers?.name||'عميل'}</b><span>{a.customers?.phone||'بدون رقم'}</span><small>{employees.find(e=>e.id===a.employee_id)?.full_name||'موظف'} · {a.assigned_date} · {labels[a.status]||a.status}</small></div><button className="remove-task" disabled={busy} onClick={()=>removeAssignment(a.id)}>إزالة</button></article>)}{!managerTaskList.length&&<div className="empty">لا توجد أرقام مسندة ظاهرة.</div>}</div></section> : tab==='feedback' ? <section className="panel"><h2>سجل الفيدباك والمتابعات</h2><p className="muted">راجع ملاحظات المكالمات وفلتر النتائج حسب الموظف والفرع والنتيجة والتاريخ.</p><div className="feedback-filters"><label>الموظف<select value={feedbackEmployee} onChange={e=>setFeedbackEmployee(e.target.value)}><option value="all">كل الموظفين</option>{employees.map(emp=><option key={emp.id} value={emp.id}>{emp.full_name}</option>)}</select></label><label>نتيجة المكالمة<select value={feedbackOutcome} onChange={e=>setFeedbackOutcome(e.target.value)}><option value="all">كل النتائج</option>{['answered','no_answer','busy','callback','not_interested','complaint','positive','converted'].map(v=><option key={v} value={v}>{({answered:'رد',no_answer:'لم يرد',busy:'مشغول',callback:'إعادة اتصال',not_interested:'غير مهتم',complaint:'شكوى',positive:'مهتم',converted:'تم الطلب'})[v]}</option>)}</select></label><label>الفرع<select value={feedbackBranch} onChange={e=>setFeedbackBranch(e.target.value)}><option value="all">كل الفروع</option><option value="العشرين">العشرين</option><option value="الدقي">الدقي</option></select></label><label>من تاريخ<input type="date" value={feedbackFrom} onChange={e=>setFeedbackFrom(e.target.value)}/></label><label>إلى تاريخ<input type="date" value={feedbackTo} onChange={e=>setFeedbackTo(e.target.value)}/></label><label>بحث بالعميل أو الرقم<input value={feedbackSearch} onChange={e=>setFeedbackSearch(e.target.value)} placeholder="اسم العميل أو رقم الهاتف"/></label></div><div className="feedback-count">عدد النتائج: {filteredFollowups.length}</div><div className="list">{filteredFollowups.map(f=>{const task=assignments.find(a=>a.id===f.assignment_id), customer=task?.customers||{}, employee=employees.find(e=>e.id===f.employee_id);return <article className="feedback-card" key={f.id}><div className="feedback-head"><b>{customer.name||'عميل'}</b><span className="pill">{({answered:'رد',no_answer:'لم يرد',busy:'مشغول',callback:'إعادة اتصال',not_interested:'غير مهتم',complaint:'شكوى',positive:'مهتم',converted:'تم الطلب'})[f.outcome]||f.outcome}</span></div><div className="feedback-meta">{customer.phone||'بدون رقم'} · {employee?.full_name||'موظف'} · {customer.branch||'فرع غير محدد'}</div><p>{f.feedback||'بدون ملاحظات'}</p><small>{f.created_at?new Date(f.created_at).toLocaleString('ar-EG'):''}</small></article>})}{!filteredFollowups.length&&<div className="empty">لا توجد نتائج مطابقة للفلاتر.</div>}</div></section> : tab==='noanswer' ? <section className="panel"><h2>إعادة توزيع العملاء اللي مردّوش</h2><p className="muted">حدد العملاء اللي حالتهم «لم يرد»، واختار موظفًا آخر. هيتنقلوا له كمكالمات جديدة.</p><label>الموظف الجديد<select value={reassignEmployee} onChange={e=>setReassignEmployee(e.target.value)}><option value="">اختر الموظف</option>{employees.map(emp=><option key={emp.id} value={emp.id}>{emp.full_name}</option>)}</select></label><div className="list">{noAnswerTasks.map(a=><label className="customer" key={a.id}><input type="checkbox" checked={selectedNoAnswer.includes(a.id)} onChange={e=>setSelectedNoAnswer(v=>e.target.checked?[...v,a.id]:v.filter(id=>id!==a.id))}/><div className="grow"><b>{a.customers?.name||'عميل'}</b><span>{a.customers?.phone||''}</span><small>الموظف الحالي: {employees.find(x=>x.id===a.employee_id)?.full_name||'موظف آخر'} · {a.customers?.branch||''}</small></div><span className="pill">لم يرد</span></label>)}{!noAnswerTasks.length&&<div className="empty">لا توجد أرقام بحالة «لم يرد» حاليًا.</div>}</div><button disabled={busy||!reassignEmployee||!selectedNoAnswer.length} onClick={reassignNoAnswer}>إعادة إسناد {selectedNoAnswer.length} عميل</button></section> : tab==='blocked' ? <section className="panel"><h2>حظر أرقام الهاتف</h2><p className="muted">الرقم المحظور يختفي من مهام الموظفين، ولا يدخل في أي توزيع جديد حتى لو كان مكررًا في ملف العملاء.</p><form onSubmit={addBlockedPhone}><label>رقم الهاتف<input type="tel" value={blockPhoneInput} onChange={e=>setBlockPhoneInput(e.target.value)} placeholder="01xxxxxxxxx" required/></label><label>سبب الحظر (اختياري)<input value={blockReason} onChange={e=>setBlockReason(e.target.value)} placeholder="مثلاً: طلب عدم الاتصال"/></label><button disabled={busy}>حظر الرقم</button></form><h3>الأرقام المحظورة ({blockedPhones.length})</h3><div className="list">{blockedPhones.map(b=><article className="customer" key={b.normalized_phone}><div className="grow"><b>{b.phone_display}</b><small>{b.reason||'بدون سبب مسجل'}</small></div><button className="smallbtn" disabled={busy} onClick={()=>removeBlockedPhone(b.normalized_phone)}>إلغاء الحظر</button></article>)}{!blockedPhones.length&&<div className="empty">لا توجد أرقام محظورة.</div>}</div></section> : tab==='assign' ? <section className="panel"><h2>توزيع العملاء على الموظفين</h2><label>الموظف<select value={assignEmployee} onChange={e=>setAssignEmployee(e.target.value)}><option value="">اختر الموظف</option>{employees.map(emp=><option key={emp.id} value={emp.id}>{emp.full_name}</option>)}</select></label><label>الفرع<select value={assignBranch} onChange={e=>{setAssignBranch(e.target.value);setChosenCustomers([])}}><option>العشرين</option><option>الدقي</option></select></label><label>تاريخ التكليف<input type="date" value={assignDate} onChange={e=>setAssignDate(e.target.value)}/></label><label>عدد المكالمات للموظف<input type="number" min="1" max="1000" value={callQuota} onChange={e=>setCallQuota(e.target.value)}/></label><div className="stats"><div className="stat"><strong>{assignmentStats.total}</strong><span>إجمالي عملاء الفرع</span></div><div className="stat"><strong>{assignmentStats.assigned}</strong><span>تم توزيعهم</span></div><div className="stat"><strong>{assignmentStats.remaining}</strong><span>متبقي للتوزيع</span></div></div><button disabled={busy||!assignEmployee||!employees.length} onClick={randomAssignCustomers}>اسند {callQuota||0} رقم جديد للموظف تلقائيًا</button><p className="muted">النظام يستبعد كل عميل سبق إسناده لهذا الموظف، ويمنع تكرار الرقم في نفس اليوم مع موظف آخر.</p><p>أو حدد العملاء يدويًا:</p><div className="list">{customers.filter(c=>c.branch===assignBranch&&!blockedPhones.some(b=>b.normalized_phone===normalizePhone(c.phone))).map(c=><label className="customer" key={c.id}><input type="checkbox" checked={chosenCustomers.includes(c.id)} onChange={e=>setChosenCustomers(v=>e.target.checked?[...v,c.id]:v.filter(id=>id!==c.id))}/><div className="grow"><b>{c.name||'بدون اسم'}</b><span>{c.phone}</span><small>{c.area||c.address||''}</small></div></label>)}{!customers.some(c=>c.branch===assignBranch&&!blockedPhones.some(b=>b.normalized_phone===normalizePhone(c.phone)))&&<div className="empty">لا يوجد عملاء مسجلون لهذا الفرع حالياً. استورد ملف العملاء أولاً وتأكد من تحديد الفرع.</div>}</div><button disabled={busy||!assignEmployee||!chosenCustomers.length} onClick={assignCustomers}>توزيع {chosenCustomers.length} عميل</button></section> : tab==='import' ? <section className="panel"><h2>إضافة عملاء من Excel</h2><p>ارفع ملف Excel وسيتم إدخال الأرقام الجديدة فقط، مع احتساب المكرر وغير الصالح من خلال قاعدة البيانات.</p><label>فرع الملف<select value={importBranch} onChange={e=>setImportBranch(e.target.value)}><option value="العشرين">العشرين</option><option value="الدقي">الدقي</option></select></label><p className="muted">سيتم تسجيل كل العملاء في الفرع المختار هنا، إلا إذا كان الملف يحتوي على عمود فرع محدد.</p><div className="file"><b>اختيار ملف العملاء</b><p className="muted">اضغط الزر لفتح ملفات الهاتف واختيار ملف Excel أو CSV.</p><input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" disabled={busy} onChange={e=>{const picked=e.currentTarget.files?.[0]||null;setFile(picked);setError('');setNotice(picked?'تم اختيار الملف: '+picked.name:'')}}/></div>{file&&<div className="file-picked"><span>الملف المختار: <b>{file.name}</b></span><button type="button" className="smallbtn" disabled={busy} onClick={()=>setFile(null)}>تغيير الملف</button></div>}<button disabled={!file||busy} onClick={importExcel}>{busy?'جاري الاستيراد...':'ابدأ الاستيراد'}</button>{importResult&&<div className="result"><b>ملخص الاستيراد</b><p>جديد: {importResult.inserted??importResult.new_count??'—'}</p><p>مكرر: {importResult.duplicates??'—'}</p><p>غير صالح: {importResult.invalid??'—'}</p><p>إجمالي الصفوف: {importResult.total??'—'}</p></div>}</section> : tab==='customers' ?
      <section className="customers-page"><input className="search" placeholder="ابحث بالاسم أو رقم الهاتف..." value={search} onChange={e=>setSearch(e.target.value)}/><div className="feedback-count">إجمالي العملاء في قاعدة البيانات: {customerTotal.toLocaleString('ar-EG')} · تم تحميل: {customers.length.toLocaleString('ar-EG')}</div><div className="list">{visibleCustomers.map(c=><article className="customer" key={c.id}><div className="avatar">{(c.name||'؟').slice(0,1)}</div><div className="grow"><b>{c.name||'بدون اسم'}</b><span>{c.phone}</span><small>{[c.area,c.address].filter(Boolean).join(' · ')||'لا يوجد عنوان'}</small></div><span className="pill">{c.branch||'غير محدد'}</span></article>)}{!visibleCustomers.length&&<div className="empty">لا توجد نتائج ضمن العملاء المحمّلين</div>}{customersHasMore&&<button className="load-more" disabled={customersLoading} onClick={loadMoreCustomers}>{customersLoading?'جاري تحميل المزيد...':'عرض 100 عميل إضافي'}</button>}{!customersHasMore&&customers.length>0&&<div className="end-list">تم عرض كل العملاء</div>}</div></section> : <section className="home-dashboard"><div className="welcome"><span>لوحة الإدارة</span><h1>أهلاً بيك 👋</h1><p>ملخص قاعدة العملاء وإدارة الفريق</p></div><div className="stats"><div className="stat total-customers"><strong>{customerTotal.toLocaleString('ar-EG')}</strong><span>إجمالي العملاء المسجلين</span></div><div className="stat"><strong>{employees.length.toLocaleString('ar-EG')}</strong><span>الموظفون النشطون</span></div><div className="stat"><strong>{assignments.filter(a=>a.status!=='removed').length.toLocaleString('ar-EG')}</strong><span>المهام الحالية</span></div></div><div className="home-actions"><button onClick={()=>setTab('customers')}>عرض قائمة العملاء</button><button onClick={()=>setTab('import')}>إضافة عملاء من Excel</button><button onClick={()=>setTab('assign')}>توزيع مهام جديدة</button></div><p className="muted">قائمة العملاء مخفية من الرئيسية. افتح «العملاء» لعرض الأسماء والأرقام والبحث فيها.</p></section>}
    </> : <>
      <section className="welcome"><span>مهامي اليومية</span><h1>أهلاً {profile?.full_name||''} 👋</h1><p>سجّل نتيجة كل مكالمة بعد الانتهاء منها.</p></section>
      <div className="stats"><div className="stat"><strong>{myTasks.length}</strong><span>إجمالي المهام</span></div><div className="stat"><strong>{myTasks.filter(a=>a.status==='pending').length}</strong><span>متبقي</span></div><div className="stat"><strong>{myTasks.filter(a=>a.status!=='pending').length}</strong><span>تم التعامل</span></div></div>
      {currentTask ? <section className="panel current-call"><span className="pill">المكالمة التالية · {pendingTasks.length} متبقية</span><h2>{currentTask.customers?.name||'عميل'}</h2><h3 className="phone-number">{currentTask.customers?.phone||'لا يوجد رقم هاتف'}</h3><p>{currentTask.customers?.address||currentTask.customers?.area||'لا يوجد عنوان مسجل'}</p><div className="contact-actions"><a className="callbtn" href={currentTask.customers?.phone?'tel:'+String(currentTask.customers.phone).replace(/[^+0-9]/g,''):undefined}>اتصال بالعميل</a><a className="whatsappbtn" target="_blank" rel="noreferrer" href={currentTask.customers?.phone?'https://wa.me/'+(normalizePhone(currentTask.customers.phone).startsWith('0')?'2'+normalizePhone(currentTask.customers.phone):normalizePhone(currentTask.customers.phone).startsWith('20')?normalizePhone(currentTask.customers.phone):'20'+normalizePhone(currentTask.customers.phone)):undefined}>واتساب العميل</a></div><button disabled={!currentTask.customers?.phone} onClick={()=>{setSelected(currentTask);setOutcome('answered');setFeedback('');setNextAt('');setError('')}}>تسجيل نتيجة المكالمة والـ Feedback</button><p className="muted">بعد حفظ نتيجة المكالمة وكتابة الـ Feedback سيظهر الرقم التالي تلقائيًا.</p></section> : <div className="empty">{myTasks.length ? 'ممتاز! خلصت كل المكالمات المسندة إليك.' : 'لا توجد مهام مسندة إليك حالياً.'}</div>}
      {selected&&<div className="modal"><div className="panel"><button className="close" onClick={()=>setSelected(null)}>×</button><h2>نتيجة المكالمة</h2><b>{selected.customers?.name} · {selected.customers?.phone}</b><label>النتيجة<select value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="answered">رد</option><option value="no_answer">لم يرد</option><option value="busy">مشغول</option><option value="callback">إعادة اتصال</option><option value="not_interested">غير مهتم</option><option value="complaint">شكوى</option><option value="positive">مهتم</option><option value="converted">تم الطلب</option></select></label><label>ملاحظات / Feedback<textarea required value={feedback} onChange={e=>setFeedback(e.target.value)} placeholder="اكتب ملخص المكالمة..."/></label><label>موعد إعادة الاتصال (اختياري)<input type="datetime-local" value={nextAt} onChange={e=>setNextAt(e.target.value)}/></label><button disabled={busy} onClick={saveFollowup}>حفظ</button></div></div>}
    </>}
    <footer>TOP BURGER CRM · نسخة موبايل تجريبية</footer>
  </main>
}
createRoot(document.getElementById('root')).render(<App/>)