import axios from 'axios';
import {API_BASE_URL,getAuthToken} from '../config/api';
import {parseDirectory,parseDetail,type AuthorizationPatch,type DirectoryPage,type IdentityDetail,type IdentityKind} from '../utils/passportAdminData';

const base=API_BASE_URL+'/api/v1/island-passports/admin';
const config=(signal?:AbortSignal)=>({headers:{Authorization:'Bearer '+(getAuthToken()??'')},signal,timeout:12000});
export interface DirectoryQuery{page:number;size:number;q?:string;kind?:IdentityKind}
export interface PassportAdminApi{
 list(query:DirectoryQuery,signal?:AbortSignal):Promise<DirectoryPage>;
 detail(id:number,signal?:AbortSignal):Promise<IdentityDetail>;
 authorize(id:number,patch:AuthorizationPatch):Promise<void>;
}
export const passportAdminApi:PassportAdminApi={
 list:(query,signal)=>axios.get<unknown>(base+'/',{...config(signal),params:query}).then(r=>parseDirectory(r.data)),
 detail:(id,signal)=>axios.get<unknown>(base+'/'+id,config(signal)).then(r=>parseDetail(r.data)),
 authorize:async(id,patch)=>{await axios.patch(base+'/'+id+'/authorization',patch,config())},
};
export function passportError(error:unknown,operation:'list'|'detail'|'save'){
 const status=axios.isAxiosError(error)?error.response?.status:undefined;
 if(status===401||status===403)return '当前后台账号没有此项操作的权限。';
 if(status===409)return '这位岛民的授权刚刚发生变化，请重新读取后再编辑。';
 if(status===404)return '身份或接口不存在，请刷新数据。';
 if(status===422)return '授权验证未通过，请检查房间、权限和理由。';
 return operation==='save'?'授权未保存，请检查连接并重试。':operation==='detail'?'无法读取这位岛民的详情，请重试。':'暂时无法读取岛民名册，请重试。';
}
export const passportConflict=(error:unknown)=>axios.isAxiosError(error)&&error.response?.status===409;
