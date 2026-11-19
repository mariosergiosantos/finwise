jest.mock('../../lib/prisma', () => ({
  prisma: {
    institution: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    account: { count: jest.fn() },
    investment: { updateMany: jest.fn() },
    financing: { updateMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { InstitutionService } from './institution.service';

const service = new InstitutionService();

const knownError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('erro', { code, clientVersion: '7.0.0' });

describe('InstitutionService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    // Sem tx dedicado, a transacao interativa roda no proprio client mockado.
    (prisma.$transaction as jest.Mock).mockImplementation((fn: (tx: unknown) => unknown) => fn(prisma));
    (prisma.investment.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
    (prisma.financing.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
  });

  it('lista instituicoes do usuario ordenadas por nome', async () => {
    (prisma.institution.findMany as jest.Mock).mockResolvedValue([{ id: 'i1' }]);

    await expect(service.list('user-1')).resolves.toEqual([{ id: 'i1' }]);
    expect(prisma.institution.findMany).toHaveBeenCalledWith({ where: { userId: 'user-1' }, orderBy: { name: 'asc' } });
  });

  describe('create', () => {
    it('cria com sigla em maiusculas', async () => {
      (prisma.institution.create as jest.Mock).mockResolvedValue({ id: 'i1' });

      await service.create('user-1', { name: 'Nubank', sigla: 'nu', color: '#8B5CF6' });

      expect(prisma.institution.create).toHaveBeenCalledWith({
        data: { name: 'Nubank', sigla: 'NU', color: '#8B5CF6', userId: 'user-1' },
      });
    });

    it('retorna duplicate em P2002', async () => {
      (prisma.institution.create as jest.Mock).mockRejectedValue(knownError('P2002'));

      await expect(service.create('user-1', { name: 'Nubank', sigla: 'NU', color: '#fff' })).resolves.toEqual({ duplicate: true });
    });

    it('propaga erros desconhecidos', async () => {
      (prisma.institution.create as jest.Mock).mockRejectedValue(new Error('db down'));

      await expect(service.create('user-1', { name: 'Nubank', sigla: 'NU', color: '#fff' })).rejects.toThrow('db down');
    });
  });

  describe('update', () => {
    it('atualiza escopando por userId e normaliza a sigla', async () => {
      (prisma.institution.update as jest.Mock).mockResolvedValue({ id: 'i1' });

      await service.update('user-1', 'i1', { sigla: 'itu' });

      expect(prisma.institution.update).toHaveBeenCalledWith({
        where: { id: 'i1', userId: 'user-1' },
        data: { sigla: 'ITU' },
      });
    });

    it('nao toca na sigla quando ela nao foi informada', async () => {
      (prisma.institution.update as jest.Mock).mockResolvedValue({ id: 'i1' });

      await service.update('user-1', 'i1', { name: 'Novo' });

      expect(prisma.institution.update).toHaveBeenCalledWith({
        where: { id: 'i1', userId: 'user-1' },
        data: { name: 'Novo' },
      });
    });

    describe('cópia do nome nas posições (investimentos e financiamentos)', () => {
      const makeTx = () => ({
        institution: { update: jest.fn().mockResolvedValue({ id: 'i1', name: 'Itaú Unibanco' }) },
        investment: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
        financing: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      });

      it('renomear atualiza o texto institution das posições do usuário na mesma transação', async () => {
        const tx = makeTx();
        (prisma.$transaction as jest.Mock).mockImplementationOnce((fn: (t: unknown) => unknown) => fn(tx));

        await new InstitutionService(null).update('user-1', 'i1', { name: ' Itaú Unibanco ' });

        const expected = { where: { userId: 'user-1', institutionId: 'i1' }, data: { institution: 'Itaú Unibanco' } };
        expect(tx.institution.update).toHaveBeenCalledWith({ where: { id: 'i1', userId: 'user-1' }, data: { name: ' Itaú Unibanco ' } });
        expect(tx.investment.updateMany).toHaveBeenCalledWith(expected);
        expect(tx.financing.updateMany).toHaveBeenCalledWith(expected);
        // Nada fora da transação: tudo passou pelo tx.
        expect(prisma.institution.update).not.toHaveBeenCalled();
        expect(prisma.investment.updateMany).not.toHaveBeenCalled();
        expect(prisma.financing.updateMany).not.toHaveBeenCalled();
      });

      it('sem mudança de nome não abre transação nem mexe nas posições', async () => {
        (prisma.institution.update as jest.Mock).mockResolvedValue({ id: 'i1', name: 'Itaú' });

        await new InstitutionService(null).update('user-1', 'i1', { color: '#fff', sigla: 'it' });

        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(prisma.investment.updateMany).not.toHaveBeenCalled();
      });

      it('se a cópia nas posições falha, o erro sobe e o rename não é dado como feito', async () => {
        const tx = makeTx();
        tx.financing.updateMany.mockRejectedValue(new Error('db caiu'));
        (prisma.$transaction as jest.Mock).mockImplementationOnce((fn: (t: unknown) => unknown) => fn(tx));
        const follower = { renameInstitution: jest.fn() };

        await expect(new InstitutionService(follower).update('user-1', 'i1', { name: 'Novo' })).rejects.toThrow('db caiu');
        expect(follower.renameInstitution).not.toHaveBeenCalled();
      });
    });

    describe('propagação do novo nome ao wealth', () => {
      const follower = { renameInstitution: jest.fn() };
      const withFollower = new InstitutionService(follower);

      beforeEach(() => follower.renameInstitution.mockReset().mockResolvedValue(undefined));

      it('avisa o wealth com o nome já salvo quando o nome muda', async () => {
        (prisma.institution.update as jest.Mock).mockResolvedValue({ id: 'i1', name: 'Itaú Unibanco' });

        await withFollower.update('user-1', 'i1', { name: ' Itaú Unibanco ' });

        expect(follower.renameInstitution).toHaveBeenCalledWith('user-1', 'i1', 'Itaú Unibanco');
      });

      it('não chama o wealth quando só cor ou sigla mudam', async () => {
        (prisma.institution.update as jest.Mock).mockResolvedValue({ id: 'i1', name: 'Itaú' });

        await withFollower.update('user-1', 'i1', { color: '#fff', sigla: 'it' });

        expect(follower.renameInstitution).not.toHaveBeenCalled();
      });

      it('não chama o wealth quando o rename falha (notFound / duplicate)', async () => {
        (prisma.institution.update as jest.Mock).mockRejectedValueOnce(knownError('P2025'));
        await withFollower.update('user-1', 'i1', { name: 'X' });
        (prisma.institution.update as jest.Mock).mockRejectedValueOnce(knownError('P2002'));
        await withFollower.update('user-1', 'i1', { name: 'X' });

        expect(follower.renameInstitution).not.toHaveBeenCalled();
      });

      it('mantém o rename mesmo se o wealth estiver fora do ar', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        (prisma.institution.update as jest.Mock).mockResolvedValue({ id: 'i1', name: 'Novo' });
        follower.renameInstitution.mockRejectedValue(new Error('timeout'));

        await expect(withFollower.update('user-1', 'i1', { name: 'Novo' })).resolves.toEqual({ id: 'i1', name: 'Novo' });
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
      });

      it('sem wealth configurado, só atualiza', async () => {
        (prisma.institution.update as jest.Mock).mockResolvedValue({ id: 'i1', name: 'Novo' });

        await expect(new InstitutionService(null).update('user-1', 'i1', { name: 'Novo' })).resolves.toEqual({ id: 'i1', name: 'Novo' });
      });
    });

    it('mapeia P2025 para notFound e P2002 para duplicate', async () => {
      (prisma.institution.update as jest.Mock).mockRejectedValueOnce(knownError('P2025'));
      await expect(service.update('user-1', 'i1', { name: 'X' })).resolves.toEqual({ notFound: true });

      (prisma.institution.update as jest.Mock).mockRejectedValueOnce(knownError('P2002'));
      await expect(service.update('user-1', 'i1', { name: 'X' })).resolves.toEqual({ duplicate: true });
    });

    it('propaga erros desconhecidos', async () => {
      (prisma.institution.update as jest.Mock).mockRejectedValue(new Error('db down'));

      await expect(service.update('user-1', 'i1', { name: 'X' })).rejects.toThrow('db down');
    });
  });

  describe('delete', () => {
    it('retorna notFound quando a instituicao nao e do usuario', async () => {
      (prisma.institution.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.delete('user-1', 'i1')).resolves.toEqual({ notFound: true });
      expect(prisma.institution.delete).not.toHaveBeenCalled();
    });

    it('retorna conflict quando ha contas vinculadas', async () => {
      (prisma.institution.findUnique as jest.Mock).mockResolvedValue({ id: 'i1' });
      (prisma.account.count as jest.Mock).mockResolvedValue(2);

      await expect(service.delete('user-1', 'i1')).resolves.toEqual({ conflict: true });
      expect(prisma.institution.delete).not.toHaveBeenCalled();
    });

    it('exclui quando nao ha contas vinculadas', async () => {
      (prisma.institution.findUnique as jest.Mock).mockResolvedValue({ id: 'i1' });
      (prisma.account.count as jest.Mock).mockResolvedValue(0);
      (prisma.institution.delete as jest.Mock).mockResolvedValue({});

      await expect(service.delete('user-1', 'i1')).resolves.toEqual({ ok: true });
      expect(prisma.institution.delete).toHaveBeenCalledWith({ where: { id: 'i1', userId: 'user-1' } });
    });

    it('trata P2025 na corrida como notFound e propaga o resto', async () => {
      (prisma.institution.findUnique as jest.Mock).mockResolvedValue({ id: 'i1' });
      (prisma.account.count as jest.Mock).mockResolvedValue(0);
      (prisma.institution.delete as jest.Mock).mockRejectedValueOnce(knownError('P2025'));
      await expect(service.delete('user-1', 'i1')).resolves.toEqual({ notFound: true });

      (prisma.institution.delete as jest.Mock).mockRejectedValueOnce(new Error('db down'));
      await expect(service.delete('user-1', 'i1')).rejects.toThrow('db down');
    });
  });
});
