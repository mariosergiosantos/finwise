export interface LogContext {
  correlationId: string;
  userId?: string;
  route?: string;
  operation?: string;
}
