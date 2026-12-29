"""Dedicated Waline hook integration fixture, no operator DB/provider."""
import os,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
if os.getenv('WALINE_AI_HOOK_FIXTURE')!='1' or os.getenv('WALINE_INTERNAL_ORIGIN')!='http://127.0.0.1:18391':
    raise RuntimeError('Explicit dedicated fixture opt-in required')
os.environ['ENVIRONMENT']='development'
os.environ['ENV_FILE']=str(Path(__file__).parent/'nonexistent-waline-ai-env')
os.environ['DATABASE_URL']='sqlite:///./.waline-ai-fixture-unused.db'
os.environ['SECRET_KEY']='waline-ai-fixture-secret-not-production'
for name in ('GLM_API_KEY','DEEPSEEK_API_KEY','KIMI_API_KEY'):
    os.environ[name]=''
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from fastapi import FastAPI, HTTPException, Request, Depends
from app.api.deps import get_db,get_current_active_superuser
from app.api.v1 import waline_ai as api
from app.services import waline_ai as svc
from app.models.waline_ai import ensure_waline_ai_schema,WalineAITask
from app.core.database import engine as operator_engine
from unittest.mock import AsyncMock,patch
import uvicorn
engine=create_engine('sqlite://',poolclass=StaticPool,connect_args={'check_same_thread':False})
ensure_waline_ai_schema(engine)
app=FastAPI()
for router in (api.admin_router,api.internal_router,api.public_router): app.include_router(router)
def isolated():
    with Session(engine) as db: yield db
def only_fixture(request:Request):
    if request.headers.get('authorization')!='Bearer fixture-hook-only':
        raise HTTPException(401)
app.dependency_overrides[get_db]=isolated
app.dependency_overrides[get_current_active_superuser]=only_fixture
patch.object(operator_engine,'connect',side_effect=AssertionError('operator DB forbidden')).start()
svc.available_provider=lambda cfg: True
mock=AsyncMock(return_value='{"emotions":["欣喜"],"intents":["分享体验"],"reply":"欢迎留言！","risk":"normal"}')
svc.run_provider=mock
@app.get('/ready')
def ready(): return {'fixture':True,'ai_calls':mock.await_count}
@app.post('/fixture/process-one',dependencies=[Depends(only_fixture)])
async def process(): return {'processed':await svc.process_one(engine),'calls':mock.await_count}
if __name__=='__main__':
    uvicorn.run(app,host='127.0.0.1',port=18096,log_level='warning',access_log=False)


