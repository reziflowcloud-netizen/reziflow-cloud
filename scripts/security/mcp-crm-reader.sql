-- REVIEW-ONLY owner procedure; no credentials; never runtime DDL.
-- Approved role must be LOGIN/NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOINHERIT/
-- NOREPLICATION/NOBYPASSRLS, no role memberships, no object ownership.
GRANT USAGE ON SCHEMA public TO :"reader_role";
GRANT SELECT (id,status) ON public."Organization" TO :"reader_role";
GRANT SELECT (id,"organizationId",role,"restrictedAccess","sessionVersion") ON public."User" TO :"reader_role";
GRANT SELECT (id,"organizationId","createdAt",source,status,"convertedClientId","convertedAt") ON public."Lead" TO :"reader_role";
GRANT SELECT (id,"organizationId","createdAt") ON public."Client" TO :"reader_role";
GRANT SELECT (id,"organizationId","createdAt",status,"documentsReady","clientId","serviceId") ON public."Case" TO :"reader_role";
GRANT SELECT (id,"organizationId") ON public."Service" TO :"reader_role";
GRANT SELECT (id,"organizationId","createdAt",status,"dueDate") ON public."Task" TO :"reader_role";
-- No User.password/email, names/contact details, money/messages/documents,
-- CRM writes, sequences, migration metadata, DDL, admin membership or BYPASSRLS.
