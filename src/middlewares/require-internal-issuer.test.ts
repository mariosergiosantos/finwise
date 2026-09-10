import { requireInternalIssuer } from './require-internal-issuer';

function makeReply() {
  return { status: jest.fn().mockReturnThis(), send: jest.fn() };
}

function makeRequest(internalCaller?: string) {
  return {
    internalCaller,
    method: 'POST',
    url: '/internal/admin/plans',
    log: { warn: jest.fn() },
  } as any;
}

describe('requireInternalIssuer', () => {
  it('permite quando o emissor esta na allowlist', async () => {
    const guard = requireInternalIssuer(['admin-service']);
    const request = makeRequest('admin-service');
    const reply = makeReply();

    await guard(request, reply as any);

    expect(reply.status).not.toHaveBeenCalled();
  });

  it('retorna 403 quando request.internalCaller esta ausente', async () => {
    const guard = requireInternalIssuer(['admin-service']);
    const request = makeRequest(undefined);
    const reply = makeReply();

    await guard(request, reply as any);

    expect(request.log.warn).toHaveBeenCalled();
    expect(reply.status).toHaveBeenCalledWith(403);
    expect(reply.send).toHaveBeenCalledWith({
      message: 'Forbidden: caller not authorized for this internal route.',
    });
  });

  it('retorna 403 quando o emissor nao esta na allowlist', async () => {
    const guard = requireInternalIssuer(['admin-service']);
    const request = makeRequest('ai-service');
    const reply = makeReply();

    await guard(request, reply as any);

    expect(reply.status).toHaveBeenCalledWith(403);
  });
});
