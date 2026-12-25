# Import Config — Actual DMS Headers (25-12-2026 raw reports varun lock kelele)
Header auto-detect: pahilya 15 rows scan, 2-3 keywords (JC/Regn/Customer) match = header row.
Missing column asel tar preview madhe alert + import stop.

## S204_Not_Invoiced (header row 2) -> category not_invoiced, assign advisor (Siddhu default queue manager confirm)
JC No. | JC Date | Completed date | Job Type | Registration No. | Parts Value | Labour Value | Amount
Mapping: jc_no, closure_date=Completed date, job_type_raw, regn_no, parts_amt_ex_oil=Parts Value, amount=Amount, due=today+1

## S904_Delivery (header row 1) -> category open_jc (fakt JcStatus != Closed), assign advisor
JobCardNo | JobCardDate | Customer | Model | RegnNo | JobType | ServiceMode | JcStatus | NoOfDaysPending | pendingReason | remarks
Mapping: jc_no, customer_name, model_raw, regn_no, job_type_raw, problem=pendingReason/remarks, due=today (days pending nusar priority)

## S605_JobCard_Details (header row 6) -> zero_bill / repeat / PSF base
SlNo | Job Card No | Job Card Date | Customer | Vehicle Model | Regn No | Job Type | Service Mode | Mechanic | Supervisor | (+ pudhe Invoiced Parts/Labour, PSF Rating columns)
Mapping: jc_no, customer, model_raw, regn, job_type_raw, assigned_name_raw=Supervisor/Mechanic (category nusar), oil/parts split S605_Parts lines varun (oil part codes vegale)
Note: Engine No / mobile import karaycha nahi.

## NPS_Dissatisfied (header row 4) -> category psf_dissatisfied, assign Service Advisor, technician remark madhe
Jobcard No | Jobcard Date | Customer Name | Technician | Service Advisor | REG No | Model Name | NPS Rating | L1/L2 Drivers | remarks columns
Mapping: jc_no, closure=Jobcard Date, due=closure+3, dms_due=closure+7, nps_score, problem=L1/L2+remarks

## S704_Dissatisfied_Track (header row 1) -> psf_dissatisfied (Attend on blank fakt)
Customer | JC Date | Followup Date | Reg No | Serv Adv name | Mech Name | Problem Mentioned By Customer | Appoint on | Attend on
Mapping: jc_no null (regn var import_key), assigned=Serv Adv name, problem, due=Followup Date

## S106_Appointment_All (header row 4) -> SUMMARY ONLY, customer list nahi
Employee | Total Appointment | Cust Attended | In Followup | Auto Closure
Use: fakt dashboard count verify sathi. Customer tasks sathi DMS detail/SMR report lagel, toparyant Quick Add.

## S702_PSF_Due_Done (header row 4) -> SUMMARY ONLY
Due Dt (JC Closed Dt +7) | due | contacted | satisfied | dissatisfied | pending | Rating Avg
Use: daily_append_log + dashboard verify. Customer list S703 register madhun.

## Alias seed (normalized lowercase madhe store karayche)
- Priya Kadam: priya rajendra kadam, priya kadam, priya
- Sarika Gadekar: sarika gadekar, sarika
- Siddhu Dhobi: siddhu dhobi, siddhu
- Rahul Suryawanshi: rahul suryawanshi, rahul
- Parshuram Suryawanshi: parshuram suryawanshi, parmaeshwar dhaware? NAHI — vegla manus asu shakto, manager confirm karel
- Rohan Bhadke: rohan bhadke, rohan
- Shivram Chate: shivram chate, shivram ghodake? NAHI — don nav distat, manager confirm karel
Match nahi = Unassigned queue, manager dashboard var red badge. Fuzzy matching nahi.
