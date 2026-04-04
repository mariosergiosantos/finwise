export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      investments: {
        Row: {
          id: string
          user_id: string
          name: string
          type: Database["public"]["Enums"]["investment_type"]
          institution: string | null
          amount: number
          current_value: number | null
          start_date: string
          end_date: string | null
          rate: number | null
          rate_type: Database["public"]["Enums"]["rate_type"] | null
          status: Database["public"]["Enums"]["investment_status"]
          description: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          type?: Database["public"]["Enums"]["investment_type"]
          institution?: string | null
          amount: number
          current_value?: number | null
          start_date?: string
          end_date?: string | null
          rate?: number | null
          rate_type?: Database["public"]["Enums"]["rate_type"] | null
          status?: Database["public"]["Enums"]["investment_status"]
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          type?: Database["public"]["Enums"]["investment_type"]
          institution?: string | null
          amount?: number
          current_value?: number | null
          start_date?: string
          end_date?: string | null
          rate?: number | null
          rate_type?: Database["public"]["Enums"]["rate_type"] | null
          status?: Database["public"]["Enums"]["investment_status"]
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      financings: {
        Row: {
          id: string
          user_id: string
          name: string
          type: Database["public"]["Enums"]["financing_type"]
          institution: string | null
          total_amount: number
          outstanding_amount: number
          monthly_payment: number
          interest_rate: number | null
          installments_total: number
          installments_paid: number
          start_date: string
          end_date: string | null
          status: Database["public"]["Enums"]["financing_status"]
          description: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          type?: Database["public"]["Enums"]["financing_type"]
          institution?: string | null
          total_amount: number
          outstanding_amount: number
          monthly_payment: number
          interest_rate?: number | null
          installments_total: number
          installments_paid?: number
          start_date?: string
          end_date?: string | null
          status?: Database["public"]["Enums"]["financing_status"]
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          type?: Database["public"]["Enums"]["financing_type"]
          institution?: string | null
          total_amount?: number
          outstanding_amount?: number
          monthly_payment?: number
          interest_rate?: number | null
          installments_total?: number
          installments_paid?: number
          start_date?: string
          end_date?: string | null
          status?: Database["public"]["Enums"]["financing_status"]
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      budgets: {
        Row: {
          category: string
          created_at: string
          id: string
          month: number | null
          monthly_limit: number
          updated_at: string
          user_id: string
          year: number | null
        }
        Insert: {
          category: string
          created_at?: string
          id?: string
          month?: number | null
          monthly_limit: number
          updated_at?: string
          user_id: string
          year?: number | null
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          month?: number | null
          monthly_limit?: number
          updated_at?: string
          user_id?: string
          year?: number | null
        }
        Relationships: []
      }
      imported_files: {
        Row: {
          created_at: string
          file_name: string
          file_type: string | null
          id: string
          status: string
          transactions_count: number | null
          user_id: string
          bank: string | null
          total_amount: number | null
          reference_month: number | null
          reference_year: number | null
        }
        Insert: {
          created_at?: string
          file_name: string
          file_type?: string | null
          id?: string
          status?: string
          transactions_count?: number | null
          user_id: string
          bank?: string | null
          total_amount?: number | null
          reference_month?: number | null
          reference_year?: number | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_type?: string | null
          id?: string
          status?: string
          transactions_count?: number | null
          user_id?: string
          bank?: string | null
          total_amount?: number | null
          reference_month?: number | null
          reference_year?: number | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          account: string | null
          amount: number
          category: string
          created_at: string
          description: string
          id: string
          status: Database["public"]["Enums"]["transaction_status"]
          sub_category: string | null
          transaction_date: string
          type: Database["public"]["Enums"]["transaction_type"]
          updated_at: string
          user_id: string
        }
        Insert: {
          account?: string | null
          amount: number
          category: string
          created_at?: string
          description: string
          id?: string
          status?: Database["public"]["Enums"]["transaction_status"]
          sub_category?: string | null
          transaction_date?: string
          type: Database["public"]["Enums"]["transaction_type"]
          updated_at?: string
          user_id: string
        }
        Update: {
          account?: string | null
          amount?: number
          category?: string
          created_at?: string
          description?: string
          id?: string
          status?: Database["public"]["Enums"]["transaction_status"]
          sub_category?: string | null
          transaction_date?: string
          type?: Database["public"]["Enums"]["transaction_type"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      transaction_status: "confirmed" | "pending" | "review"
      transaction_type: "income" | "expense"
      investment_type: "fixed_income" | "variable_income" | "funds" | "savings" | "crypto" | "others"
      investment_status: "active" | "redeemed" | "matured"
      rate_type: "prefixado" | "posfixado" | "hibrido"
      financing_type: "real_estate" | "vehicle" | "personal" | "education" | "other"
      financing_status: "active" | "paid_off" | "cancelled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      transaction_status: ["confirmed", "pending", "review"],
      transaction_type: ["income", "expense"],
      investment_type: ["fixed_income", "variable_income", "funds", "savings", "crypto", "others"],
      investment_status: ["active", "redeemed", "matured"],
      rate_type: ["prefixado", "posfixado", "hibrido"],
      financing_type: ["real_estate", "vehicle", "personal", "education", "other"],
      financing_status: ["active", "paid_off", "cancelled"],
    },
  },
} as const
