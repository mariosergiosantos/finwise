# FinWise Backend

Sistema de gestão financeira pessoal com inteligência artificial.

## 🚀 Funcionalidades

- **Autenticação**: Cadastro e login com JWT
- **Finanças**: Controle de investimentos e financiamentos
- **Transações**: Registro e categorização de despesas e receitas
- **IA**: Análise inteligente de transações e sugestões personalizadas
- **Logs**: Sistema de logging completo com diferentes níveis

## 🛠️ Tecnologias

- **Node.js**
- **Fastify**
- **TypeScript**
- **Supabase**
- **Zod**
- **JWT**
- **Bcrypt**

## 📋 Pré-requisitos

- Node.js 18+
- npm
- Supabase account

## ⚙️ Instalação

1. Clone o repositório:
   ```bash
   git clone <url-do-repositorio>
   cd backend
   ```

2. Instale as dependências:
   ```bash
   npm install
   ```

3. Configure as variáveis de ambiente:
   ```bash
   cp .env.example .env
   # Edite o arquivo .env com suas credenciais
   ```

4. Execute as migrações do banco de dados:
   ```bash
   npm run db:migrate
   ```

5. Inicie o servidor:
   ```bash
   npm run dev
   ```

## 🧪 Testes

Para rodar os testes:

```bash
# Testes unitários
npm run test

# Testes de integração
npm run test:integration

# Testes com cobertura
npm run test:coverage
```

## 📂 Estrutura do Projeto

```
src/
├── app.ts              # Configuração do servidor Fastify
├── config/             # Configurações do sistema
│   └── env.ts          # Gerenciamento de variáveis de ambiente
├── lib/                # Utilitários e integrações
│   ├── ai-adapter.ts   # Adaptador para modelos de IA
│   ├── crypto.ts       # Funções de criptografia
│   ├── file-parser.ts  # Parseador de arquivos
│   ├── gemini.ts       # Integração com Gemini
│   ├── logger-instance.ts # Instância do logger
│   ├── logger.decorator.ts # Decoradores de log
│   ├── logger.ts       # Sistema de logging
│   ├── ollama.ts       # Integração com Ollama
│   ├── schemas.ts      # Schemas Zod
│   └── supabase.ts     # Cliente Supabase
├── middlewares/        # Middlewares do Fastify
│   ├── log-context.ts  # Contexto de log
│   ├── request-logger.ts # Logger de requisições
│   └── verify-jwt.ts   # Verificação de JWT
├── modules/            # Módulos da aplicação
│   ├── analytics/      # Análises financeiras
│   ├── auth/           # Autenticação
│   ├── financings/     # Financiamentos
│   ├── investments/    # Investimentos
│   ├── invoices/       # Faturas
│   └── transactions/   # Transações
└── test/               # Testes
    ├── integration/    # Testes de integração
    └── mocks/          # Mocks para testes
```

## 📝 Rotas Disponíveis

### Autenticação
- `POST /auth/register` - Registrar novo usuário
- `POST /auth/login` - Login de usuário

### Transações
- `GET /transactions` - Listar transações
- `POST /transactions` - Criar transação
- `GET /transactions/:id` - Obter transação por ID
- `PUT /transactions/:id` - Atualizar transação
- `DELETE /transactions/:id` - Deletar transação
- `POST /transactions/ai/analyze` - Analisar transações com IA

### Investimentos
- `GET /investments` - Listar investimentos
- `POST /investments` - Criar investimento
- `GET /investments/:id` - Obter investimento por ID
- `PUT /investments/:id` - Atualizar investimento
- `DELETE /investments/:id` - Deletar investimento

### Financiamentos
- `GET /financings` - Listar financiamentos
- `POST /financings` - Criar financiamento
- `GET /financings/:id` - Obter financiamento por ID
- `PUT /financings/:id` - Atualizar financiamento
- `DELETE /financings/:id` - Deletar financiamento

### Faturas
- `GET /invoices` - Listar faturas
- `POST /invoices` - Criar fatura
- `POST /invoices/parse` - Parsear fatura de PDF

### Análises
- `GET /analytics/summary` - Resumo financeiro
- `GET /analytics/categories` - Análise por categoria

## 🔐 Segurança

- Senhas criptografadas com bcrypt
- Autenticação via JWT
- Validação de dados com Zod
- Proteção contra SQL Injection

## 📊 Logs

O sistema possui diferentes níveis de log:
- `DEBUG` - Informações detalhadas para desenvolvimento
- `INFO` - Informações gerais sobre o funcionamento
- `WARN` - Avisos sobre situações inesperadas
- `ERROR` - Erros que precisam de atenção
- `CRITICAL` - Erros críticos que podem parar o sistema

## 🚀 Deploy

Para fazer deploy na Vercel:

```bash
# Build do projeto
npm run build

# Iniciar servidor em produção
npm run start
```

## 🤝 Contribuindo

1. Faça um fork do projeto
2. Crie uma branch para sua feature (`git checkout -b feature/NovaFuncionalidade`)
3. Commit suas mudanças (`git commit -m 'Adiciona nova funcionalidade'`)
4. Push para a branch (`git push origin feature/NovaFuncionalidade`)
5. Abra um Pull Request

## 📄 Licença

Este projeto está sob a licença MIT.

## 📞 Suporte

Para suporte, abra uma issue no repositório.

## 🙏 Agradecimentos

- Fastify team
- TypeScript community
- Supabase team
- Zod community

---

**Desenvolvido com ❤️ por FinWise Team**
