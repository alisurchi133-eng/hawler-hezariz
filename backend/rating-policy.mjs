// SHABAND custom rating policy; independent of FIDE and Chess.com ratings.
export const floor=100,ceiling=4000;
export function ratingDelta(a,b,result){
 const t=Math.min(500,Math.abs(a-b))/500, strong=a>=b;
 if(result==='1/2-1/2'){const d=Math.round(7*t);return strong?[-d,d]:[d,-d];}
 const white=result==='1-0',upset=white?!strong:strong;
 if(a===b)return white?[8,-8]:[-8,8];
 if(!upset){const d=Math.round(8-7*t);return white?[d,-d]:[-d,d];}
 const gain=Math.round(8+12*t),loss=Math.round(8+37*t);
 return white?[gain,-loss]:[-loss,gain];
}
// SQL mirrors ratingDelta; reads current ratings inside the atomic match-finalization batch.
export function deltaSQL(a,b,result,side){
 if(!['1-0','0-1','1/2-1/2'].includes(result))throw Error('Invalid result');
 const other=side==='w'?b:a,own=side==='w'?a:b;
 const t='(MIN(500,ABS(('+own+')-('+other+')))/500.0)';
 if(result==='1/2-1/2')return '(CASE WHEN ('+own+')>=('+other+') THEN -1 ELSE 1 END)*CAST(ROUND(7*'+t+') AS INTEGER)';
 const won=(side==='w')===(result==='1-0');
 return '(CASE WHEN ('+own+')=('+other+') THEN '+(won?8:-8)+' WHEN ('+own+')'+(won?'<':'>')+'('+other+') THEN '+(won?'CAST(ROUND(8+12*'+t+') AS INTEGER)':'-CAST(ROUND(8+37*'+t+') AS INTEGER)')+' ELSE '+(won?'':'-')+'CAST(ROUND(8-7*'+t+') AS INTEGER) END)';
}
export async function ratingTables(db){
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS swiss_ratings(uid TEXT NOT NULL,mode TEXT NOT NULL,rating INTEGER NOT NULL DEFAULT 1200,games INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(uid,mode))"),
 db.prepare("CREATE TABLE IF NOT EXISTS swiss_rating_results(game_id TEXT PRIMARY KEY,mode TEXT NOT NULL,white_uid TEXT NOT NULL,black_uid TEXT NOT NULL,white_delta INTEGER NOT NULL,black_delta INTEGER NOT NULL,created INTEGER NOT NULL)"),
 db.prepare("CREATE TABLE IF NOT EXISTS rating_review(game_id TEXT PRIMARY KEY, mode TEXT NOT NULL,white_uid TEXT NOT NULL,black_uid TEXT NOT NULL,white_rating INTEGER NOT NULL,black_rating INTEGER NOT NULL,white_delta INTEGER NOT NULL,black_delta INTEGER NOT NULL,result TEXT NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL,reviewed INTEGER,reviewer TEXT,note TEXT)"),
 db.prepare("CREATE TABLE IF NOT EXISTS rating_import(uid TEXT PRIMARY KEY,username TEXT NOT NULL, email TEXT NOT NULL, method TEXT NOT NULL, rapid INTEGER NOT NULL,blitz INTEGER NOT NULL, proof1 TEXT,proof2 TEXT,status TEXT NOT NULL,created INTEGER NOT NULL,reviewed INTEGER,reviewer TEXT,note TEXT)"),
 db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS rating_import_approved_name ON rating_import(username COLLATE NOCASE) WHERE status='approved'")
 ]);
}
