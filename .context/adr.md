# Architecture Decision Record (ADR) — FinWise Hub

**Versão:** 1.0.0  
**Status:** Efetivado  
**Papel:** Single Source of Truth (SSoT) para Arquitetura e Engenharia de Software.

---

## 1. Stack Tecnológica Core

### 1.1 Linguagem e Runtime
| Camada | Tecnologia | Justificativa Técnica |
| :--- | :--- | :--- |
| **Backend Runtime** | **Node.js (LTS)** | Alta performance para workloads I/O-intensive, ecossistema maduro e suporte nativo a operações assíncronas. |
| **Frontend Runtime** | **Vite + React 18** | Build ultra-rápido, ecossistema de componentes vasto (shadcn/ui) e suporte nativo a Modern Web standards. |
| **Linguagem** | **TypeScript (Strict)** | Tipagem estática para redução de bugs em tempo de execução, melhor suporte a IDE e documentação auto-gerada eficiente. |

### 1.2 Frameworks Principais
*   **Backend:** **Fastify 5**. Focado em baixíssimo overhead e performance extrema. Utiliza um ecossistema de plugins que força o encapsulamento e a modularidade desde o início.
*   **Frontend:** **shadcn/ui + Tailwind CSS**. Garante consistência visual e velocidade de entrega através de componentes acessíveis e estilização utilitária.
*   **Gestão de Estado/Cache:** **TanStack Query (React Query)** para o frontend, garantindo sincronização de estado servidor-cliente e cache automático.

### 1.3 Persistência de Dados
*   **Relacional (SQL):** **PostgreSQL (via Prisma ORM no Backend)**. Banco principal para dados transacionais, garantindo consistência ACID.
*   **Estratégia de Schema:** Migrações Prisma versionadas, garantindo que o banco de dados evolua de forma previsível e auditável via backend. O frontend não possui acesso direto ao banco.

---

## 2. Padrões de Arquitetura

### 2.1 Estilo Arquitetural: Monolito Modular
Adotamos o **Monolito Modular** como padrão inicial. Cada domínio de negócio (ex: *transactions*, *analytics*) deve ser isolado em seu próprio módulo com fronteiras claras. Isso permite escalabilidade organizacional sem a complexidade prematura de microserviços, facilitando uma futura extração se necessário.

### 2.2 Design de Código e Princípios
*   **Clean Architecture & SOLID:** Separação rigorosa entre a camada de visualização (Componentes) e a lógica de negócio (Custom Hooks que chamam a API).
*   **Hexagonal Architecture (Ports & Adapters):** Dependências externas devem ser abstraídas por `Adapters` ou `Providers` (localizados em `src/lib` ou `src/integrations`), permitindo a troca de provedores com impacto mínimo no core.
*   **Validation:** Uso obrigatório de **Zod** para validação de esquemas de entrada (Input Validation) e coerção de tipos tanto no backend quanto no frontend (formulários).

### 2.3 Comunicação
*   **Síncrona:** RESTful APIs utilizando JSON, rigorosamente documentadas via **OpenAPI 3 (Swagger)** fornecidas pelo Fastify. O frontend utiliza `axios` ou `fetch` para consumir os endpoints.
*   **Assíncrona:** Padrão **Event-driven** para tarefas de background no backend.

---

## 3. Infraestrutura e Deploy

### 3.1 Containerização
*   **Padrão:** Docker.
*   **Multi-stage Builds:** Obrigatório para reduzir a superfície de ataque e o tamanho das imagens (utilizando imagens `alpine` ou `distroless` em produção).
*   **Orquestração:** **Kubernetes (K8s)** para ambientes de produção e homologação, garantindo alta disponibilidade, auto-healing e escalabilidade horizontal.

### 3.2 CI/CD (Automation)
Toda esteira de automação (GitHub Actions/GitLab CI) deve executar obrigatoriamente:
1.  **Code Analysis:** ESLint (TS Strict) e Prettier.
2.  **Quality Gates:** Testes Unitários e de Integração (mínimo 85% de cobertura via Vitest ou Jest).
3.  **Security Scan:** Auditoria de vulnerabilidades em dependências (`npm audit`) e analise estática (SAST).

### 3.3 Observabilidade
*   **Logs:** Estruturados em JSON via **Pino** no backend.
*   **Métricas:** Exposição de endpoints `/metrics` (Prometheus) para monitoramento de latência (P99), taxa de erro e consumo de recursos.
*   **Tracing:** Implementação de `Correlation IDs` para rastreabilidade de requisições de ponta a ponta.

---

## 4. Segurança e Governança

### 4.1 Autenticação e Autorização
*   **Protocolo:** JWT.
*   **Provedor:** Autenticação nativa implementada no Backend Fastify.
*   **Políticas:** O frontend armazena o token de forma segura (LocalStorage/Cookies) e o anexa em toda requisição (`Authorization: Bearer <token>`). Toda ação de negócio deve ser validada e autorizada pelo servidor (Backend).

### 4.2 Gestão de Segredos
*   **Proibição:** Nunca comitar segredos ou arquivos `.env` no controle de versão.
*   **Injeção:** Utilizar Secret Managers nativos da plataforma de cloud ou injeção via variáveis de ambiente protegidas no CI/CD.

### 4.3 Proteção de Dados (OWASP & LGPD)
*   **Sanitização:** Validação estrita de todos os inputs (Zod) para prevenir SQL Injection e XSS.
*   **Criptografia:** Dados sensíveis (PII) devem ser criptografados em repouso.
*   **Headers:** Uso mandatório de `@fastify/helmet` no backend e políticas de CORS restritivas.

---

> [!IMPORTANT]
> **Conformidade:** Este documento é autoritativo. Qualquer desvio técnico significativo deve ser formalizado através de uma RFC (Request for Comments) aprovada pelo corpo de arquitetura.
