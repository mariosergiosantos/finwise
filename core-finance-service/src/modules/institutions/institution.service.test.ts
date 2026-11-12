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
  },
}));

import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { InstitutionService } from './institution.service';

const service = new InstitutionService();

const knownError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('erro', { code, clientVersion: '7.0.0' });

describe('InstitutionService', () => {
  beforeEach(() => jest.resetAllMocks());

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
