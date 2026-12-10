"""Optional inference service. Install maia2, fastapi, uvicorn, python-chess.
Run: uvicorn maia-server:app --app-dir tools --host 127.0.0.1 --port 8765
Model weights are obtained by the official Maia2 package. Not deployed by this file.
"""
import threading
import chess
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from maia2 import model, inference
app=FastAPI()
app.add_middleware(CORSMiddleware,allow_origins=["https://alisurchi133-eng.github.io"],allow_methods=["GET","POST"],allow_headers=["Content-Type"])
lock=threading.Lock()
models={}
class Position(BaseModel):
    fen: str = Field(max_length=120)
    elo: int = Field(ge=800,le=2200)
    opponent_elo: int = Field(ge=800,le=3000)
    mode: str = "rapid"
@app.get("/health")
def health():
    return {"service":"maia2","loaded":list(models)}
@app.post("/move")
def move(p:Position):
    if p.mode not in ("rapid","blitz"): raise HTTPException(400,"Invalid mode")
    try: board=chess.Board(p.fen)
    except ValueError: raise HTTPException(400,"Invalid FEN")
    if not board.is_valid() or board.is_game_over(): raise HTTPException(400,"Invalid or terminal position")
    with lock:
        if p.mode not in models:
            models[p.mode]=model.from_pretrained(type=p.mode,device="cpu")
        probabilities,_=inference.inference_each(models[p.mode],inference.prepare(),p.fen,p.elo,p.opponent_elo)
    legal={m.uci() for m in board.legal_moves}
    choices={m:float(v) for m,v in probabilities.items() if m in legal}
    if not choices: raise HTTPException(503,"No legal prediction")
    return {"move":max(choices,key=choices.get),"model":"maia2","target_elo":p.elo,"calibrated":False}
