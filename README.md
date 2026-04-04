# FinWise Hub

**FinWise Hub** is a modern personal finance management application built with React, TypeScript, and Supabase. It helps users track their expenses, manage budgets, and gain insights into their financial health.

## Features

- **Dashboard**: Overview of monthly spending, budget utilization, and recent transactions.
- **Transactions**: Comprehensive list of all transactions with filtering and categorization.
- **Import Inbox**: Upload bank statements (PDF/OFX) and let AI categorize transactions automatically.
- **Budgeting**: Create and manage monthly budgets for different categories.
- **Reports**: Visual charts and insights into spending patterns.
- **Authentication**: Secure login and user management via Supabase.

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite
- **Styling**: Tailwind CSS, Shadcn UI
- **State Management**: TanStack Query (React Query)
- **Data Fetching**: Axios
- **Backend**: Supabase (PostgreSQL, Auth)
- **AI/ML**: Groq API (for transaction categorization)

## Setup

### Prerequisites

- Node.js (v18+ recommended)
- npm or yarn

### Installation

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd finwise-hub
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Environment Configuration:
   Create a `.env` file in the root directory with the following variables:
   ```env
   VITE_SUPABASE_PROJECT_ID="your-project-id"
   VITE_SUPABASE_PUBLISHABLE_KEY="your-publishable-key"
   VITE_SUPABASE_URL="https://your-project.supabase.co"
   VITE_BACKEND_URL="http://localhost:3333"
   VITE_GROQ_API_KEY="your-groq-api-key"
   ```

### Development

Start the development server:

```bash
npm run dev
```

The application will be available at `http://localhost:5173`.

## Project Structure

```
finwise-hub/
├── src/
│   ├── api/          # API client configurations
│   ├── components/   # Reusable UI components
│   ├── hooks/        # Custom React hooks (useTransactions, useAuth, etc.)
│   ├── lib/          # Utility functions and constants
│   ├── pages/        # Page components (Dashboard, Transactions, etc.)
│   ├── App.tsx       # Main application component
│   └── main.tsx      # Entry point
├── .env              # Environment variables
└── package.json      # Project dependencies
```

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Contributing

Contributions are welcome! Please read our [CONTRIBUTING.md](CONTRIBUTING.md) for more information.

## Support

If you encounter any issues or have questions, please open an issue on the GitHub repository.
