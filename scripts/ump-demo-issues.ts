import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
const LOW="75816038-2d35-4f05-acea-af2554481043", RIV="e4fd8f5b-ed67-4d6b-aec7-fab4deb3028c", KAN="fd9db995-65a1-4b93-855e-71408143c876", SUN="9e1c7280-be92-4be9-9a1e-46a6a17a1dfa";
const NOMSA="f8de5476-d8f2-4d1b-bb9a-9a524ff079ef", NOMSA_UID="f102c668-84e8-4a7d-ab5e-e7615c2e97c0";
const TAG="[UVU demo data]";
const day=86400000, now=Date.now(), ago=(d:number)=>new Date(now-d*day).toISOString();
const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 });
const housingUid = users.users.find(u=>u.email==="uvu.housing@demo.grow-link.co.za")!.id;
// clean previous runs
const accs=[LOW,RIV,KAN,SUN];
await db.from("maintenance_requests").delete().in("accommodation_id",accs).like("description",`%${TAG}%`);
await db.from("transport_schedules").delete().in("accommodation_id",accs).like("notes",`%${TAG}%`);
await db.from("internet_speed_tests").delete().in("accommodation_id",accs).like("location_note",`%${TAG}%`);
const rooms:Record<string,string[]>={};
for(const a of accs){ const {data}=await db.from("rooms").select("id").eq("accommodation_id",a).limit(20); rooms[a]=(data??[]).map(r=>r.id); }
type I=[string,string,string,string,string,number,number|null,string?]; // acc,title,category,priority,status,ageDays,fixDays,closeNote
const issues:I[]=[
 [LOW,"Shower drain blocked in Block A washroom","plumbing","medium","completed",80,2,"Drain cleared and trap replaced"],
 [LOW,"Geyser not heating – Room A12","hot_water","high","completed",70,1,"Element replaced"],
 [LOW,"Wi-Fi drops in study room","ict","medium","completed",55,3,"Access point moved, speed now 24 Mbps"],
 [LOW,"Broken window latch – Room B04","doors_windows","low","completed",40,4,"Latch replaced"],
 [LOW,"Stove plate not working in kitchen 2","appliances","medium","completed",25,2,"Plate replaced"],
 [LOW,"Corridor light out – Block C","electrical","low","completed",12,1,"Bulb and starter replaced"],
 [LOW,"Leaking basin tap – Room A07","plumbing","low","in_progress",4,null],
 [LOW,"Bin area not cleared on Friday","waste","medium","open",1,null],
 [RIV,"Wi-Fi below 10 Mbps on 2nd floor","ict","high","awaiting_parts",35,null],
 [RIV,"Only 8 stoves for 60 students","appliances","high","in_progress",60,null],
 [RIV,"Fire extinguisher service expired","security","urgent","completed",50,6,"Extinguishers serviced, tags renewed"],
 [RIV,"Shower head broken – Room 14","plumbing","medium","completed",30,3,"Shower head replaced"],
 [RIV,"Door lock jammed – Room 22","doors_windows","high","completed",20,1,"Lock cylinder replaced"],
 [RIV,"No hot water in Block B","hot_water","high","assigned",6,null],
 [RIV,"Plug socket sparking – Room 9","electrical","urgent","completed",9,1,"Socket replaced by electrician"],
 [KAN,"Not enough showers – queue every morning","plumbing","high","open",45,null],
 [KAN,"Basin cracked in shared bathroom","plumbing","medium","completed",38,5,"Basin replaced"],
 [KAN,"Single room too small (7.1 m²)","other","medium","open",40,null],
 [KAN,"Fridge not cooling in kitchen","appliances","medium","completed",22,4,"Gas regassed"],
 [KAN,"Wi-Fi password not shared with new residents","ict","low","completed",15,1,"Password posted in common room"],
 [KAN,"Ceiling leak after rain – Room 3","carpentry","high","in_progress",10,null],
 [SUN,"Fire certificate expired – no fire drill","security","urgent","open",75,null],
 [SUN,"Roof leaking over sharing rooms","carpentry","urgent","open",65,null],
 [SUN,"Only 4 showers for 72 students","plumbing","urgent","open",60,null],
 [SUN,"No Wi-Fi in most rooms","ict","high","assigned",50,null],
 [SUN,"Exposed wiring in corridor","electrical","urgent","awaiting_parts",42,null],
 [SUN,"Broken toilet seat – Block 2","plumbing","low","completed",30,12,"Seat replaced"],
 [SUN,"Security gate not locking","security","high","open",18,null],
 [SUN,"Rubbish piling up behind building","waste","medium","open",8,null],
];
const names=["Thabo M.","Lerato N.","Sipho D.","Zanele K.","Kagiso P.","Ayanda S.","Mpho R.","Nandi T."];
const rows=issues.map(([acc,title,category,priority,status,age,fix,note],i)=>{
  const created=ago(age), rm=rooms[acc][i%Math.max(rooms[acc].length,1)]??null;
  const rep=i%5===0;
  return { accommodation_id:acc, room_id:rm, title, category, priority, status,
    description:`${title}. ${TAG}`, area_type: /Block|kitchen|corridor|study|washroom|bin|gate|building|roof|queue|showers|bathroom|stoves/i.test(title)?"common_area":"room",
    reporter_role: rep?"house_rep":"student", reporter_name: names[i%names.length],
    created_at:created, updated_at: fix!=null?ago(age-fix):ago(Math.max(age-1,0)),
    due_at:new Date(now-age*day+(priority==="urgent"?2:priority==="high"?5:10)*day).toISOString(),
    assigned_at: status!=="open"?ago(age-0.5):null, provider_acknowledged_at: status!=="open"?ago(age-0.5):null,
    work_started_at: ["in_progress","awaiting_parts","completed"].includes(status)?ago(age-1):null,
    completed_at: fix!=null?ago(age-fix):null, completion_approved_at: fix!=null?ago(age-fix):null,
    provider_notes: note??null, completed_by_name: fix!=null?"Residence maintenance team":null,
    student_id: null as string|null };
});
// Nomsa's own: one resolved, one outstanding at Lowveld
rows.push({...rows[1], title:"My desk lamp socket not working", category:"electrical", priority:"medium", status:"completed", description:`Socket next to my desk is dead. ${TAG}`, area_type:"room", reporter_role:"student", reporter_name:"Nomsa Khumalo", student_id:NOMSA, created_at:ago(21), updated_at:ago(19), completed_at:ago(19), completion_approved_at:ago(19), provider_notes:"Socket rewired", due_at:ago(11)} as any);
rows.push({...rows[6], title:"Wardrobe door off its hinge", category:"carpentry", priority:"low", status:"assigned", description:`Wardrobe door fell off. ${TAG}`, area_type:"room", reporter_role:"student", reporter_name:"Nomsa Khumalo", student_id:NOMSA, created_at:ago(3), updated_at:ago(2), completed_at:null, completion_approved_at:null, provider_notes:null, completed_by_name:null, work_started_at:null, due_at:new Date(now+7*day).toISOString()} as any);
const { error: me } = await db.from("maintenance_requests").insert(rows as any);
console.log("issues", rows.length, me?.message);

const bus:any[]=[];
const stops:Record<string,string>={[LOW]:"Main gate",[RIV]:"Reception",[KAN]:"Front entrance",[SUN]:"Street corner"};
for(const a of [LOW,RIV,KAN]) for(const [t,dir] of [["06:45","to_campus"],["07:30","to_campus"],["12:30","from_campus"],["16:30","from_campus"],["18:00","from_campus"]]) bus.push({accommodation_id:a,title:dir==="to_campus"?"Morning shuttle to Main Campus":"Return shuttle",direction:dir,departure_time:t,pickup_point:dir==="to_campus"?stops[a]:"Main Campus bus stop",destination:dir==="to_campus"?"UVU Main Campus":"Residence",days:["Mon","Tue","Wed","Thu","Fri"],notes:TAG});
for(const a of [LOW,RIV]) bus.push({accommodation_id:a,title:"Saturday shopping run",direction:"to_campus",departure_time:"09:00",days:["Sat"],pickup_point:stops[a],destination:"Ilanga Mall",notes:TAG});
bus.push({accommodation_id:SUN,title:"Morning shuttle (one trip only)",direction:"to_campus",departure_time:"07:00",pickup_point:stops[SUN],destination:"UVU Main Campus",days:["Mon","Tue","Wed","Thu","Fri"],notes:TAG});
const { error: be } = await db.from("transport_schedules").insert(bus); console.log("bus",bus.length,be?.message);

const speeds:Record<string,[number,number]>={[LOW]:[18,32],[RIV]:[5,14],[KAN]:[9,16],[SUN]:[1.5,6]};
const pts=["Room","Study room","Common room","Kitchen"];
const tests:any[]=[];
for(const a of accs) for(let w=0;w<10;w++) for(let k=0;k<3;k++){
  const [lo,hi]=speeds[a]; const dl=+(lo+Math.random()*(hi-lo)).toFixed(1);
  tests.push({accommodation_id:a, room_id:rooms[a][(w*3+k)%rooms[a].length]??null, student_id:a===LOW&&k===0?NOMSA:null, tested_by:a===LOW&&k===0?NOMSA_UID:housingUid, tester_role:a===LOW&&k===0?"student":"staff", download_mbps:dl, upload_mbps:+(dl/3).toFixed(1), latency_ms:Math.round(20+Math.random()*60), connection_type:"wifi", location_note:`${pts[(w+k)%4]} ${TAG}`, source:"in_app", created_at:ago(w*7+k*2+0.3), satisfaction: dl>=10?"good":"poor"});
}
const { error: te } = await db.from("internet_speed_tests").insert(tests); console.log("wifi",tests.length,te?.message);
