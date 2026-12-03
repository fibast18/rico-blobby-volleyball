const fs=require('fs');
const assert=require('assert');
const page=fs.readFileSync('index.html','utf8');
const client=fs.readFileSync('leaderboard.js','utf8');
const rules=fs.readFileSync('firestore.rules','utf8');
const admin=fs.readFileSync('functions/index.js','utf8');

assert(page.includes('Rico Volley Championship'),'championship UI missing');
assert(page.includes("window.RicoLeaderboard.submit('match',entry)"),'winning matches are not queued');
assert(page.includes("window.RicoLeaderboard.submit('rally',entry)"),'rallies are not queued');
assert(page.includes('difficulty:championshipDifficulty()'),'difficulty is not frozen into records');
assert(client.includes("QUEUE_KEY='rico-volley-championship-queue-v1'"),'offline queue missing');
assert(client.includes("metric==='match'?next<current:next>current"),'personal-best comparison missing');
assert(client.includes('navigator.share'),'sharing missing');
assert(rules.includes('request.auth != null'),'authenticated writes are not required');
assert(rules.includes("request.resource.data.uid == request.auth.uid"),'score ownership is not enforced');
assert(rules.includes('allow delete: if false'),'clients can delete standings');
assert(admin.includes("request.auth?.token?.admin!==true"),'admin custom claim is not enforced');
assert(admin.includes('archives/${archiveId}/scores'),'season archive missing');
console.log('Championship leaderboard regression checks passed.');

