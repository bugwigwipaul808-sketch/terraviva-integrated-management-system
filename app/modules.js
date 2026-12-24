// Every register in TIMS is described here. To add a field: add the column in the database, then one line here.
// Field: [key, label, type, extra]. A trailing * on the key means required.
const G = ['Male','Female'];
const M = {
  members: {title:'Members', perm:'members', table:'members', files:true, import:true, order:'created_at.desc',
    cols:['member_no','full_name','category','phone','district','status'], fields:[
    ['member_no*','Member number'],['full_name*','Full name'],['gender','Gender',G],['date_of_birth','Date of birth','date'],['nationality','Nationality'],
    ['country','Country'],['region','Region'],['district','District'],['phone','Phone number'],['email','Email','email'],
    ['address','Residential address'],['occupation','Occupation'],['education','Educational qualifications'],['skills','Professional skills'],
    ['category','Membership category','lookup:member_category'],['registration_date','Registration date','date'],['expiry_date','Membership expiry','date'],
    ['status','Status',['Pending','Active','Inactive','Suspended','Terminated','Expired']],['emergency_contact','Emergency contact'],
    ['photo','Profile picture','file'],['documents','Supporting documents','file']]},
  charges: {title:'Contributions due', perm:'contributions', table:'contribution_charges', view:'charge_balances', order:'created_at.desc',
    cols:['charge_no','member_name','category','period','expected_amount','amount_paid','balance','due_date','payment_status'], fields:[
    ['member_id*','Member','ref:members'],['category*','Contribution category','lookup:contribution_category'],
    ['period','Period (e.g. 2027-01)'],['expected_amount*','Expected amount','money'],['due_date','Due date','date'],
    ['cancelled','Cancelled','bool'],['remarks','Remarks','area']]},
  payments: {title:'Payments & receipts', perm:'contributions', table:'contribution_payments', order:'created_at.desc',
    cols:['payment_no','member_id','amount','payment_date','method','reference','status','receipt_no'], fields:[
    ['charge_id*','Contribution being paid','ref:charge_balances'],['amount*','Amount paid','money'],['payment_date*','Payment date','date'],
    ['method*','Payment method','lookup:payment_method'],['reference','Transaction reference'],['remarks','Remarks','area']],
    show:{member_id:['Member','ref:members']}},
  accounts: {title:'Payment numbers', perm:'contributions', table:'payment_accounts', order:'type.asc,provider.asc',
    cols:['type','provider','account_number','account_name','active'], fields:[
    ['type*','Type',['Mobile Money','Lipa Number','Bank']],['provider*','Network or bank (M-Pesa, Mixx by Yas, Airtel Money, CRDB ...)'],
    ['account_number*','Phone, Lipa or account number'],['account_name*','Registered name'],['active','Show to members','bool'],['instructions','How to pay','area']]},
  income: {title:'Income', perm:'finance', table:'income', files:true, order:'date_received.desc',
    cols:['ref_no','category','source','amount','date_received','status'], fields:[
    ['category*','Income category','lookup:income_category'],['amount*','Amount','money'],['date_received*','Date received','date'],
    ['source','Source'],['method','Payment method','lookup:payment_method'],['project_id','Project','ref:projects'],
    ['department_id','Department','ref:departments'],['description','Description','area'],['documents','Supporting documents','file']]},
  expenses: {title:'Expenditure', perm:'finance', table:'expenses', files:true, order:'date.desc',
    cols:['expense_no','category','description','amount','date','status'], fields:[
    ['category*','Expense category','lookup:expense_category'],['amount*','Amount','money'],['date*','Date','date'],
    ['department_id','Department','ref:departments'],['project_id','Project','ref:projects'],['paid_by','Paid by'],
    ['payment_reference','Payment reference'],['description*','Description','area'],['documents','Supporting documents','file']]},
  budgets: {title:'Budgets', perm:'finance', table:'budgets', view:'budget_status', order:'year.desc',
    cols:['name','type','year','amount','actual','remaining','utilization','status'], fields:[
    ['name*','Budget name'],['type','Type',['Annual','Department','Project','Activity']],['year*','Year','number'],
    ['department_id','Department','ref:departments'],['project_id','Project','ref:projects'],['amount*','Approved amount','money'],
    ['status','Status',['Draft','Approved','Closed']],['notes','Notes','area']]},
  correspondence: {title:'Correspondence', perm:'secretary', table:'correspondence', files:true, order:'created_at.desc',
    cols:['ref_no','type','subject','organization','deadline','status'], fields:[
    ['type','Type',['Incoming','Outgoing']],['subject*','Subject'],['sender','Sender'],['recipient','Recipient'],['organization','Organization'],
    ['date_received','Date received','date'],['date_sent','Date sent','date'],['officer_id','Responsible officer','ref:employees'],
    ['deadline','Deadline','date'],['status','Status',['Received','Under Review','Assigned','Pending Response','Responded','Completed','Archived']],
    ['action_required','Action required','area'],['remarks','Remarks','area'],['attachments','Attachments','file']]},
  meetings: {title:'Meetings', perm:'secretary', table:'meetings', files:true, order:'meeting_date.desc',
    cols:['title','meeting_date','start_time','venue','status'], fields:[
    ['title*','Meeting title'],['meeting_date*','Date','date'],['start_time','Time','time'],['venue','Venue'],
    ['status','Status',['Scheduled','Held','Postponed','Cancelled']],['agenda','Agenda','area'],['participants','Participants','area'],
    ['attendance','Attendance record','area'],['minutes','Minutes','area'],['decisions','Decisions and resolutions','area'],
    ['responsibilities','Assigned responsibilities','area'],['follow_up','Follow-up actions','area'],['attachments','Attachments','file']]},
  records: {title:'Official records', perm:'secretary', table:'records', files:true, order:'created_at.desc',
    cols:['title','type','record_date','visible_to_members','attachments'], fields:[
    ['title*','Title'],['type*','Record type','lookup:record_type'],['record_date','Date','date'],
    ['visible_to_members','Approved for members and staff to see','bool'],['description','Description','area'],['attachments','Files','file']]},
  tasks: {title:'Tasks', perm:'secretary', table:'tasks', order:'due_date.asc',
    cols:['title','assignee_id','department_id','due_date','progress','status'], fields:[
    ['title*','Task'],['assignee_id','Assigned to','ref:employees'],['department_id','Department','ref:departments'],['due_date','Deadline','date'],
    ['progress','Progress (%)','number'],['status','Status',['Pending','In Progress','Completed','Cancelled']],
    ['description','Description','area'],['update_notes','Progress notes','area']]},
  visitors: {title:'Visitors', perm:'visitors', table:'visitors', import:true, order:'visit_date.desc',
    cols:['visitor_no','full_name','organization','person_to_visit','visit_date','arrival_time','departure_time','status'], fields:[
    ['full_name*','Full name'],['organization','Organization'],['job_title','Job title'],['phone','Phone number'],['email','Email','email'],
    ['nationality','Nationality'],['country','Country'],['category','Visitor category','lookup:visitor_category'],
    ['person_to_visit','Person to visit'],['department_id','Department','ref:departments'],['visit_date*','Visit date','date'],
    ['arrival_time','Arrival time','time'],['departure_time','Departure time','time'],
    ['status','Status',['Pre-registered','Checked In','Checked Out','Cancelled']],['purpose','Purpose of visit','area'],
    ['outcome','Meeting outcome','area'],['follow_up','Follow-up required','bool'],['follow_up_date','Follow-up date','date'],['remarks','Remarks','area']]},
  employees: {title:'Employees', perm:'hr', table:'employees', files:true, import:true, order:'full_name.asc',
    cols:['employee_no','full_name','position','department_id','employment_type','status'], fields:[
    ['employee_no','Staff code (blank = generated)'],['full_name*','Full name'],['gender','Gender',G],['phone','Phone'],['email','Email','email'],['address','Address'],
    ['department_id','Department','ref:departments'],['position','Position'],['employment_type','Employment type',['Permanent','Contract','Part-time','Volunteer','Intern']],
    ['employment_date','Employment date','date'],['supervisor_id','Supervisor','ref:employees'],['status','Employment status',['Active','On Leave','Suspended','Left']],
    ['qualifications','Qualifications','area'],['job_description','Job description','area'],['training_records','Training records','area'],
    ['photo','Profile picture','file'],['documents','Contracts and documents','file']]},
  leave: {title:'Leave', perm:'hr', table:'leave_requests', files:true, order:'created_at.desc',
    cols:['employee_id','type','start_date','end_date','status','review_notes'], fields:[
    ['employee_id*','Employee','ref:employees'],['type*','Leave type','lookup:leave_type'],['start_date*','From','date'],['end_date*','To','date'],
    ['reason','Reason','area'],['documents','Supporting documents','file']]},
  attendance: {title:'Attendance', perm:'hr', table:'attendance', order:'date.desc',
    cols:['employee_id','date','status','time_in','time_out'], fields:[
    ['employee_id*','Employee','ref:employees'],['date*','Date','date'],['status','Status',['Present','Absent','Late','Field Work','On Leave']],
    ['time_in','Time in','time'],['time_out','Time out','time'],['notes','Notes','area']]},
  reports: {title:'Monthly staff reports', perm:'reports', table:'monthly_reports', files:true, order:'month.desc',
    cols:['employee_id','department_id','month','beneficiaries','status','submitted_at'], show:{department_id:['Department','ref:departments'],submitted_at:['Submitted','text']}, fields:[
    ['employee_id*','Employee','ref:employees'],['month*','Reporting month (any day in it)','date'],
    ['activities_planned','Activities planned','area'],['activities_implemented','Activities implemented','area'],['achievements','Achievements','area'],
    ['challenges','Challenges encountered','area'],['solutions','Solutions applied','area'],['beneficiaries','Beneficiaries reached','number'],
    ['not_completed','Activities not completed','area'],['not_completed_reasons','Reasons for incomplete activities','area'],
    ['lessons','Lessons learned','area'],['recommendations','Recommendations','area'],['next_month_plan','Planned activities for next month','area'],
    ['documents','Supporting documents','file'],['photos','Photos and evidence','file'],['comments','Additional comments','area']]},
  departments: {title:'Departments', perm:'departments', table:'departments', order:'name.asc',
    cols:['name','head_id','description'], fields:[
    ['name*','Department name'],['head_id','Department head','ref:employees'],['description','Description','area'],
    ['annual_work_plan','Annual work plan','area'],['activities','Activities','area'],['performance_indicators','Performance indicators','area'],
    ['achievements','Achievements','area'],['challenges','Challenges','area']]},
  projects: {title:'Projects', perm:'projects', table:'projects', files:true, order:'created_at.desc',
    cols:['project_no','name','location','coordinator_id','progress','status'], show:{progress:['Progress %','text']}, fields:[
    ['name*','Project name'],['location','Location'],['coordinator_id','Coordinator','ref:employees'],['department_id','Department','ref:departments'],
    ['funding_source','Funding source'],['partners','Project partners'],['start_date','Start date','date'],['end_date','Expected completion','date'],
    ['budget','Approved budget','money'],['target_beneficiaries','Target beneficiaries','number'],['beneficiaries_reached','Beneficiaries reached','number'],
    ['status','Status',['Proposed','Pending Approval','Approved','Active','On Hold','Completed','Cancelled']],
    ['description','Description','area'],['objectives','Objectives','area'],['indicators','Indicators','area'],['achievements','Achievements','area'],
    ['challenges','Challenges','area'],['documents','Documents and evidence','file']]},
  activities: {title:'Project activities', perm:'projects', table:'project_activities', order:'deadline.asc',
    cols:['project_id','title','deadline','planned_value','achieved_value','weight','status'], fields:[
    ['project_id*','Project','ref:projects'],['title*','Activity / milestone'],['deadline','Deadline','date'],['planned_value','Planned (target)','number'],
    ['achieved_value','Achieved','number'],['weight','Weight towards completion','number'],['status','Status',['Planned','In Progress','Completed','Cancelled']],
    ['evidence','Progress evidence','area'],['notes','Notes','area']]},
  stakeholders: {title:'Partners & stakeholders', perm:'partners', table:'stakeholders', files:true, import:true, order:'name.asc',
    cols:['name','category','contact_person','phone','agreement_end','status'], fields:[
    ['name*','Name'],['category*','Category','lookup:stakeholder_category'],['contact_person','Contact person'],['phone','Phone'],['email','Email','email'],
    ['address','Address'],['partnership_area','Area of partnership'],['agreement_start','Agreement start','date'],['agreement_end','Agreement end','date'],
    ['status','Status',['Prospective','Active','Dormant','Ended']],['notes','Notes','area'],['documents','Documents','file']]},
  assets: {title:'Assets', perm:'assets', table:'assets', files:true, import:true, order:'created_at.desc',
    cols:['asset_no','name','category','location','custodian_id','value','condition'], fields:[
    ['name*','Asset name'],['category','Category'],['serial_no','Serial number'],['purchase_date','Purchase date','date'],['value','Value','money'],
    ['location','Location'],['custodian_id','Custodian','ref:employees'],['condition','Condition',['Good','Fair','Needs Repair','Disposed']],
    ['notes','Notes','area'],['documents','Documents','file']]},
  procurement: {title:'Procurement', perm:'assets', table:'procurement', files:true, order:'created_at.desc',
    cols:['request_no','item','quantity','estimated_cost','supplier','needed_by','status'], fields:[
    ['item*','Item'],['quantity*','Quantity','number'],['estimated_cost','Estimated cost','money'],['supplier','Supplier'],
    ['department_id','Department','ref:departments'],['needed_by','Needed by','date'],
    ['status','Status',['Requested','Approved','Ordered','Received','Rejected']],['justification','Justification','area'],['documents','Quotations and documents','file']]},
  announcements: {title:'Announcements', perm:'announcements', table:'announcements', order:'publish_date.desc',
    cols:['title','audience','publish_date'], fields:[
    ['title*','Title'],['audience','Audience',['Everyone','Members','Staff']],['publish_date*','Publish date','date'],['body*','Message','area']]},
  lookups: {title:'Categories & lists', perm:'settings', table:'lookups', order:'kind.asc,name.asc', cols:['kind','name'], fields:[
    ['kind*','List',['member_category','contribution_category','payment_method','income_category','expense_category','visitor_category','stakeholder_category','record_type','leave_type']],
    ['name*','Value']]}
};
const NAV = [
  ['Overview',['dashboard','orgreports']],
  ['Membership & finance',['members','charges','payments','accounts','income','expenses','budgets']],
  ['Secretary office',['correspondence','meetings','records','tasks','visitors','announcements']],
  ['People',['employees','leave','attendance','reports','departments']],
  ['Programmes',['projects','activities','stakeholders','assets','procurement']],
  ['Administration',['users','lookups','audit']]
];
