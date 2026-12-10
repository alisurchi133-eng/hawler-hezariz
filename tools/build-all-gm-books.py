"""Run from repository root: python tools/build-all-gm-books.py archive.pgn [more.pgn ...]
Requires python-chess. Only use archives you have permission to redistribute.
"""
import json, pathlib, subprocess, sys
players=[
("Magnus Carlsen","Carlsen, Magnus"),("Garry Kasparov","Kasparov, Garry"),("Fabiano Caruana","Caruana, Fabiano"),("Levon Aronian","Aronian, Levon"),("Wesley So","So, Wesley"),("Shakhriyar Mamedyarov","Mamedyarov, Shakhriyar"),("Maxime Vachier-Lagrave","Vachier-Lagrave, Maxime"),("Viswanathan Anand","Anand, Viswanathan"),("Vladimir Kramnik","Kramnik, Vladimir"),("Veselin Topalov","Topalov, Veselin"),("Hikaru Nakamura","Nakamura, Hikaru"),("Ding Liren","Ding, Liren"),("Alexander Grischuk","Grischuk, Alexander"),("Alireza Firouzja","Firouzja, Alireza"),("Bobby Fischer","Fischer, Robert James"),("Anatoly Karpov","Karpov, Anatoly"),("Gukesh D","Gukesh, D"),("Ian Nepomniachtchi","Nepomniachtchi, Ian"),("Anish Giri","Giri, Anish"),("Sergey Karjakin","Karjakin, Sergey"),("Mikhail Tal","Tal, Mikhail"),("Boris Spassky","Spassky, Boris"),("Tigran Petrosian","Petrosian, Tigran V"),("Viktor Korchnoi","Korchnoi, Viktor"),("Javokhir Sindarov","Sindarov, Javokhir")]
import re
if len(sys.argv)<2: raise SystemExit(__doc__)
out=pathlib.Path("gm-books");out.mkdir(exist_ok=True)
report={}
for name,pgn in players:
    slug=re.sub(r"[^a-z0-9]+","-",name.lower()).strip("-")
    target=out/(slug+".json")
    tmp=out/(slug+".tmp")
    result=subprocess.run([sys.executable,"tools/build-gm-book.py",pgn,str(tmp),*sys.argv[1:],"--alias",name])
    if result.returncode==0:
        tmp.replace(target)
        data=json.loads(target.read_text(encoding="utf-8"))
        report[name]={"games":data["games"],"positions":len(data["positions"]),"status":"imported"}
    else:
        report[name]={"status":"missing or failed"}
(out/"coverage.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
if any(x["status"]!="imported" for x in report.values()): raise SystemExit("Incomplete coverage; see gm-books/coverage.json")
