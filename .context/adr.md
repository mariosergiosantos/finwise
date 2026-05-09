# Architecture Decision Record (ADR) — Padrão Ouro Corporativo

**Versão:** 1.0.0  
**Status:** Efetivado  
**Papel:** Single Source of Truth (SSoT) para Arquitetura de Software

---

## 1. Stack Tecnológica Core

### 1.1 Linguagem e Runtime
| Tecnologia | Escolha | Justificativa Técnica |
|------------|---------|-----------------------|
| **Runtime**| **Node.js (LTS)** | Alta performance para I/O-intensive workloads, ecossistema vasto e suporte nativo a operações assíncronas. |
| **Linguagem**| **TypeScript (Strict)** | Tipagem estática para reduzir bugs em runtime, melhor suporte a refatoração e documentação auto-gerada. |

### 1.2 Framework Principal
O framework padrão é o **Fastify**. 
- **Por quê?** Focado em baixíssimo overhead e máxima performance.
- **Diferencial:** Ecossistema baseado em plugins que força o encapsulamento e a modularidade desde o dia zero.
- **Validação:** Uso obrigatório de **Zod** para validação de esquema de entrada e saída (TypeBox como alternativa para caminhos críticos de performance).

### 1.3 Persistência de Dados
| Tipo | Tecnologia Recomenda | Estratégia |
|------|----------------------|------------|
| **Relacional (SQL)** | **PostgreSQL + Prisma ORM** | Banco principal para dados transacionais e consistência ACID. Prisma garante tipagem segura e migrations fáceis. |
| **Documento (NoSQL)** | **Redis / MongoDB** | Uso exclusivo para cache, sessões voláteis ou dados não-estruturados de alta volatilidade. |

**Regra de Acesso:** Toda interação com o banco é mediada pelo Prisma, com regras de isolamento multi-tenant garantidas por lógicas nos serviços do backend.

---

## 2. Padrões de Arquitetura

### 2.1 Estilo Arquitetural: Monolito Modular
Adotamos o **Monolito Modular** como ponto de partida. Cada domínio de negócio deve ser isolado em seu próprio módulo, com fronteiras claras, permitindo a extração para Microserviços se a escala organizacional assim exigir.

### 2.2 Design de Código e Princípios
- **SOLID & Clean Architecture:** Separação estrita entre transporte (Routes/Controllers) e regra de negócio (Services).
- **Static Handlers:** Controladores devem utilizar métodos estáticos para evitar problemas de escopo `this` e facilitar testes puros.
- **Hexagonal Architecture (Lite):** Dependências externas (DB, IA, APIs de terceiros) devem ser abstraídas por `Adapters` ou `Providers` em `src/lib`.

### 2.3 Comunicação e APIs
- **Síncrona:** RESTful APIs utilizando JSON, documentadas rigorosamente via **OpenAPI 3 (Swagger)**.
- **Assíncrona:** Padrão **Event-driven** para tarefas de background (processamento de arquivos, envio de e-mails) utilizando filas (BullMQ ou Webhooks).

---

## 3. Infraestrutura e Deploy

### 3.1 Containerização
- **Padrão:** Docker.
- **Requisito:** Multi-stage builds para reduzir o tamanho da imagem final e aumentar a segurança (distroless ou alpine).
- **Orquestração:** Kubernetes para ambientes de larga escala; Docker Compose para desenvolvimento local idêntico ao produtivo.

### 3.2 CI/CD e Qualidade
Toda esteira de automação deve obrigatóriamente executar:
1. **Linter:** ESLint (ajustado para TypeScript Strict).
2. **Testes Unitários:** Jest ou Vitest (Mínimo 85% de cobertura estrutural).
3. **Testes de Integração:** Validação de contratos de rota usando `app.inject()` ou similar.
4. **Security Scan:** Auditoria de dependências (npm audit) em cada PR.

### 3.3 Observabilidade
- **Logs:** Logs estruturados em JSON via **Pino**. Proibido o uso de `console.log`.
- **Métricas:** Exposição de endpoints `/metrics` (Prometheus) para monitoramento de latência e consumo de recursos.
- **Tracing:** Implementação de `Correlation ID` em todas as requisições para rastreabilidade cross-service.

---

## 4. Segurança e Governança

### 4.1 Autenticação e Autorização
- **Padrão:** JWT (JSON Web Token).
- **Implementação:** Autenticação nativa gerida pelo backend.
- **Validação:** O backend nunca deve confiar no claim do cliente. Todo token deve ser validado via middleware no servidor em cada requisição protegida, extraindo a identidade do token.

### 4.2 Gestão de Segredos
- **Proibição:** Nunca comitar arquivos `.env` ou segredos no Git.
- **Padrão:** Uso de variáveis de ambiente injetadas via Secret Managers (AWS Secrets Manager, HashiCorp Vault ou Vault nativo da plataforma de CI).

### 4.3 Proteção de Dados (OWASP)
- **Input Sanitization:** Validação estrita via Zod em todas as entradas.
- **Encryption:** Dados sensíveis (PII) devem ser criptografados em repouso usando **AES-256-GCM**.
- **Headers:** Uso obrigatório de `@fastify/helmet` para proteção contra ataques comuns (XSS, Clickjacking).

---

> **Aprovação:** Este documento é autoritativo. Desvios desta arquitetura exigem submissão de uma RFC (Request for Comments) ao comitê de arquitetura.
