"""Build a player-specific position book from licensed local PGN archives.
Usage: python tools/build-gm-book.py "Carlsen, Magnus" output.json archive1.pgn archive2.pgn
Requires python-chess. Exact PGN player names; repeat with aliases via --alias.
"""
import argparse, collections, hashlib, json, pathlib
import chess, chess.pgn
p=argparse.ArgumentParser(description=__doc__)
p.add_argument("player"); p.add_argument("output"); p.add_argument("pgn",nargs="+"); p.add_argument("--alias",action="append",default=[])
a=p.parse_args()
names={n.strip().casefold() for n in [a.player,*a.alias]}
positions=collections.defaultdict(collections.Counter)
seen=set(); rejected=0
for filename in a.pgn:
    with open(filename,encoding="utf-8-sig",errors="replace") as f:
        while (game:=chess.pgn.read_game(f)) is not None:
            if game.errors or game.headers.get("Variant","Standard")!="Standard":
                rejected+=1; continue
            colors={c for c,h in [(chess.WHITE,"White"),(chess.BLACK,"Black")] if game.headers.get(h,"").strip().casefold() in names}
            if not colors: continue
            board=game.board()
            moves=list(game.mainline_moves())
            key=hashlib.sha256((board.fen()+" "+" ".join(m.uci() for m in moves)+str(sorted(colors))).encode()).hexdigest()
            if key in seen: continue
            seen.add(key)
            for move in moves:
                if board.turn in colors:
                    positions[" ".join(board.fen(en_passant="legal").split()[:4])][move.uci()]+=1
                board.push(move)
if not seen: raise SystemExit("No matching valid games; check PGN player names")
out={"schema":1,"player":a.player,"games":len(seen),"rejected":rejected,"positions":positions}
pathlib.Path(a.output).write_text(json.dumps(out,separators=(",",":"),sort_keys=True),encoding="utf-8")
print(f"{len(seen)} unique games; {len(positions)} positions; {rejected} rejected")
