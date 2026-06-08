-- Performance indexes (Sprint 22)
CREATE INDEX IF NOT EXISTS "Order_outletId_status_createdAt_idx" ON "Order"("outletId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "Order_customerId_idx" ON "Order"("customerId");
CREATE INDEX IF NOT EXISTS "OrderItem_orderId_idx" ON "OrderItem"("orderId");
CREATE INDEX IF NOT EXISTS "AuditLog_merchantId_createdAt_idx" ON "AuditLog"("merchantId", "createdAt");
CREATE INDEX IF NOT EXISTS "AuditLog_module_entityId_idx" ON "AuditLog"("module", "entityId");
CREATE INDEX IF NOT EXISTS "StockMovement_outletId_createdAt_idx" ON "StockMovement"("outletId", "createdAt");

-- Immutable audit log (append-only)
CREATE OR REPLACE FUNCTION "prevent_audit_log_mutation"() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit log is immutable';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "audit_log_immutable_update" ON "AuditLog";
CREATE TRIGGER "audit_log_immutable_update"
BEFORE UPDATE ON "AuditLog"
FOR EACH ROW EXECUTE PROCEDURE "prevent_audit_log_mutation"();

DROP TRIGGER IF EXISTS "audit_log_immutable_delete" ON "AuditLog";
CREATE TRIGGER "audit_log_immutable_delete"
BEFORE DELETE ON "AuditLog"
FOR EACH ROW EXECUTE PROCEDURE "prevent_audit_log_mutation"();
