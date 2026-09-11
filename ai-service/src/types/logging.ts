export interface LogContext {
  correlationId: string;
  userId?: string;
  route?: string;
  operation?: string;
}

export interface LogMetadata extends LogContext {
  module?: string;
  context?: 'service' | 'controller' | 'middleware' | 'util' | 'worker';
  duration?: number;
  timestamp?: string;
}
