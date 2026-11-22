jest.mock('./payment.service', () => ({
  paymentService: { handleWebhook: jest.fn() },
}));

import { paymentService } from './payment.service';
import { PaymentsController } from './payments.controller';

function makeReply() {
  const reply: any = {};
  reply.status = jest.fn().mockReturnValue(reply);
  reply.send = jest.fn().mockReturnValue(reply);
  return reply;
}

describe('PaymentsController.handleWebhook', () => {
  const request = { body: '{"id":"evt_1"}', headers: { 'stripe-signature': 'sig' } } as any;

  beforeEach(() => jest.clearAllMocks());

  it('answers 200 when the event was handled', async () => {
    (paymentService.handleWebhook as jest.Mock).mockResolvedValue({ statusCode: 200 });
    const reply = makeReply();

    await PaymentsController.handleWebhook(request, reply);

    expect(paymentService.handleWebhook).toHaveBeenCalledWith('{"id":"evt_1"}', request.headers);
    expect(reply.status).toHaveBeenCalledWith(200);
    expect(reply.send).toHaveBeenCalledWith({ received: true });
  });

  it('answers 401 for an invalid signature', async () => {
    (paymentService.handleWebhook as jest.Mock).mockResolvedValue({ statusCode: 401 });
    const reply = makeReply();

    await PaymentsController.handleWebhook(request, reply);

    expect(reply.status).toHaveBeenCalledWith(401);
  });

  it('answers 409 (not 2xx) while another delivery still processes the event, so the provider resends it (BIL-02)', async () => {
    (paymentService.handleWebhook as jest.Mock).mockResolvedValue({ statusCode: 409 });
    const reply = makeReply();

    await PaymentsController.handleWebhook(request, reply);

    expect(reply.status).toHaveBeenCalledWith(409);
    expect(reply.send).not.toHaveBeenCalledWith({ received: true });
  });

  it('lets a processing failure propagate so the global handler answers 5xx and the provider resends (BIL-02)', async () => {
    (paymentService.handleWebhook as jest.Mock).mockRejectedValue(new Error('db down'));

    await expect(PaymentsController.handleWebhook(request, makeReply())).rejects.toThrow('db down');
  });
});
