// Scope B8034198789: exact designation only. No account capability/password reads.
export const designatedPrincipalSql=`SELECT u."id" AS "principalId",o."id" AS "organizationId",o."status" AS "organizationStatus"
 FROM public."User" u JOIN public."Organization" o ON u."organizationId"=o."id"
 WHERE o."name"=$1 AND u."email"=$2 LIMIT 2`;
export async function inspectDesignatedPrincipal(tx,selector) {
 if(!selector||Object.keys(selector).sort().join(',')!=='email,organizationName'||typeof selector.organizationName!=='string'||selector.organizationName.length<1||selector.organizationName.length>128||typeof selector.email!=='string'||selector.email.length<3||selector.email.length>254||!/^[^\s@]+@[^\s@]+$/.test(selector.email)) throw Error('DESIGNATED_SELECTOR_REFUSED');
 const rows=await tx.$queryRawUnsafe(designatedPrincipalSql,selector.organizationName,selector.email);
 if(rows.length!==1)return {public:{status:rows.length===0?'NO_EXACT_MATCH':'AMBIGUOUS_EXACT_MATCH',unique:false,userStatus:'NO_DEDICATED_STATUS_COLUMN',identityResolutionComplete:false},privatePins:null};
 const r=rows[0];
 if(!Number.isSafeInteger(r.principalId)||r.principalId<=0||typeof r.organizationId!=='string'||!r.organizationId||typeof r.organizationStatus!=='string'||r.organizationStatus.length>64) throw Error('DESIGNATED_RESULT_REFUSED');
 const status=['active','suspended','inactive','trial'].includes(r.organizationStatus)?r.organizationStatus:'OTHER_STATUS';
 return {public:{status:'EXACT_UNIQUE_MATCH',unique:true,organizationStatus:status,userStatus:'NO_DEDICATED_STATUS_COLUMN',adminCapability:'NOT_QUERIED_UNDER_ID_STATUS_SCOPE',identityResolutionComplete:status==='active'},privatePins:{principalId:r.principalId,organizationId:r.organizationId}};
}
