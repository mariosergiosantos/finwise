export function serviceHeader() {
  return {
    'x-service-token': process.env.SERVICE_TOKEN ?? 'integration-service-token-0123456789',
  };
}
