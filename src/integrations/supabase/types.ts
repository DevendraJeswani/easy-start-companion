export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      change_log: {
        Row: {
          action: string
          changed_at: string
          changed_by: string | null
          id: number
          new_data: Json | null
          old_data: Json | null
          row_id: string | null
          table_name: string
        }
        Insert: {
          action: string
          changed_at?: string
          changed_by?: string | null
          id?: number
          new_data?: Json | null
          old_data?: Json | null
          row_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          changed_at?: string
          changed_by?: string | null
          id?: number
          new_data?: Json | null
          old_data?: Json | null
          row_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      data_check_expectations: {
        Row: {
          expected: number
          label: string
          metric: string
          sort: number
          tolerance_pct: number
        }
        Insert: {
          expected: number
          label: string
          metric: string
          sort?: number
          tolerance_pct?: number
        }
        Update: {
          expected?: number
          label?: string
          metric?: string
          sort?: number
          tolerance_pct?: number
        }
        Relationships: []
      }
      datasets: {
        Row: {
          id: string
          imported_at: string | null
          kind: string
          label: string
        }
        Insert: {
          id: string
          imported_at?: string | null
          kind: string
          label: string
        }
        Update: {
          id?: string
          imported_at?: string | null
          kind?: string
          label?: string
        }
        Relationships: []
      }
      plan_event: {
        Row: {
          city: string
          end_date: string
          id: number
          marketing_budget: number
          name: string
          seat_cap_per_day: number
          start_date: string
          target_base: number
          target_expected: number
          target_stretch: number
          updated_at: string
        }
        Insert: {
          city: string
          end_date: string
          id?: number
          marketing_budget: number
          name: string
          seat_cap_per_day: number
          start_date: string
          target_base: number
          target_expected: number
          target_stretch: number
          updated_at?: string
        }
        Update: {
          city?: string
          end_date?: string
          id?: number
          marketing_budget?: number
          name?: string
          seat_cap_per_day?: number
          start_date?: string
          target_base?: number
          target_expected?: number
          target_stretch?: number
          updated_at?: string
        }
        Relationships: []
      }
      plan_gates: {
        Row: {
          code: string
          criteria: string
          gate_date: string
          id: string
          sort: number
          threshold_pct: number | null
          title: string
          updated_at: string
        }
        Insert: {
          code: string
          criteria: string
          gate_date: string
          id?: string
          sort?: number
          threshold_pct?: number | null
          title: string
          updated_at?: string
        }
        Update: {
          code?: string
          criteria?: string
          gate_date?: string
          id?: string
          sort?: number
          threshold_pct?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      plan_items: {
        Row: {
          budget: number
          description: string | null
          expected_added: number
          id: string
          kind: string
          name: string
          owner: string | null
          sort: number
          status: string
          updated_at: string
        }
        Insert: {
          budget?: number
          description?: string | null
          expected_added?: number
          id?: string
          kind: string
          name: string
          owner?: string | null
          sort?: number
          status?: string
          updated_at?: string
        }
        Update: {
          budget?: number
          description?: string | null
          expected_added?: number
          id?: string
          kind?: string
          name?: string
          owner?: string | null
          sort?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      src_campaigns: {
        Row: {
          data: Json
          id: number
          row_num: number
          updated_at: string
        }
        Insert: {
          data: Json
          id?: number
          row_num: number
          updated_at?: string
        }
        Update: {
          data?: Json
          id?: number
          row_num?: number
          updated_at?: string
        }
        Relationships: []
      }
      src_checkins: {
        Row: {
          data: Json
          id: number
          row_num: number
          updated_at: string
        }
        Insert: {
          data: Json
          id?: number
          row_num: number
          updated_at?: string
        }
        Update: {
          data?: Json
          id?: number
          row_num?: number
          updated_at?: string
        }
        Relationships: []
      }
      src_daily_marketing: {
        Row: {
          data: Json
          id: number
          row_num: number
          updated_at: string
        }
        Insert: {
          data: Json
          id?: number
          row_num: number
          updated_at?: string
        }
        Update: {
          data?: Json
          id?: number
          row_num?: number
          updated_at?: string
        }
        Relationships: []
      }
      src_engagement: {
        Row: {
          data: Json
          id: number
          row_num: number
          updated_at: string
        }
        Insert: {
          data: Json
          id?: number
          row_num: number
          updated_at?: string
        }
        Update: {
          data?: Json
          id?: number
          row_num?: number
          updated_at?: string
        }
        Relationships: []
      }
      src_event: {
        Row: {
          data: Json
          id: number
          row_num: number
          updated_at: string
        }
        Insert: {
          data: Json
          id?: number
          row_num: number
          updated_at?: string
        }
        Update: {
          data?: Json
          id?: number
          row_num?: number
          updated_at?: string
        }
        Relationships: []
      }
      src_field_guide: {
        Row: {
          data: Json
          id: number
          row_num: number
          updated_at: string
        }
        Insert: {
          data: Json
          id?: number
          row_num: number
          updated_at?: string
        }
        Update: {
          data?: Json
          id?: number
          row_num?: number
          updated_at?: string
        }
        Relationships: []
      }
      src_people: {
        Row: {
          data: Json
          id: number
          row_num: number
          updated_at: string
        }
        Insert: {
          data: Json
          id?: number
          row_num: number
          updated_at?: string
        }
        Update: {
          data?: Json
          id?: number
          row_num?: number
          updated_at?: string
        }
        Relationships: []
      }
      src_readme: {
        Row: {
          data: Json
          id: number
          row_num: number
          updated_at: string
        }
        Insert: {
          data: Json
          id?: number
          row_num: number
          updated_at?: string
        }
        Update: {
          data?: Json
          id?: number
          row_num?: number
          updated_at?: string
        }
        Relationships: []
      }
      src_registration_history: {
        Row: {
          data: Json
          id: number
          row_num: number
          updated_at: string
        }
        Insert: {
          data: Json
          id?: number
          row_num: number
          updated_at?: string
        }
        Update: {
          data?: Json
          id?: number
          row_num?: number
          updated_at?: string
        }
        Relationships: []
      }
      src_registrations: {
        Row: {
          data: Json
          id: number
          row_num: number
          updated_at: string
        }
        Insert: {
          data: Json
          id?: number
          row_num: number
          updated_at?: string
        }
        Update: {
          data?: Json
          id?: number
          row_num?: number
          updated_at?: string
        }
        Relationships: []
      }
      src_targets: {
        Row: {
          data: Json
          id: number
          row_num: number
          updated_at: string
        }
        Insert: {
          data: Json
          id?: number
          row_num: number
          updated_at?: string
        }
        Update: {
          data?: Json
          id?: number
          row_num?: number
          updated_at?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          campaign_id: string | null
          created_at: string
          created_by: string | null
          due_date: string | null
          id: string
          owner: string | null
          plan_item_id: string | null
          status: string
          title: string
        }
        Insert: {
          campaign_id?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          owner?: string | null
          plan_item_id?: string | null
          status?: string
          title: string
        }
        Update: {
          campaign_id?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          owner?: string | null
          plan_item_id?: string | null
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_plan_item_id_fkey"
            columns: ["plan_item_id"]
            isOneToOne: false
            referencedRelation: "plan_items"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      v_attended: {
        Row: {
          campaign_id: string | null
          day: number | null
          person_id: string | null
          registration_id: string | null
        }
        Relationships: []
      }
      v_campaigns: {
        Row: {
          campaign_id: string | null
          channel: string | null
          name: string | null
          owner_id: string | null
          owner_name: string | null
          planned_end: string | null
          planned_start: string | null
        }
        Relationships: []
      }
      v_engagement: {
        Row: {
          campaign_id: string | null
          event_type: string | null
          occurred_at: string | null
          person_id: string | null
        }
        Relationships: []
      }
      v_event: {
        Row: {
          end_date: string | null
          ends_at: string | null
          event_name: string | null
          history_end: string | null
          history_start: string | null
          start_date: string | null
          starts_at: string | null
        }
        Relationships: []
      }
      v_marketing: {
        Row: {
          campaign_id: string | null
          clicks: number | null
          d: string | null
          impressions: number | null
          reach: number | null
          spend: number | null
        }
        Relationships: []
      }
      v_people: {
        Row: {
          campaign_id: string | null
          first_seen_at: string | null
          person_id: string | null
          person_type: string | null
        }
        Relationships: []
      }
      v_reg_latest_status: {
        Row: {
          registration_id: string | null
          status: string | null
        }
        Relationships: []
      }
      v_registrations: {
        Row: {
          campaign_id: string | null
          person_id: string | null
          reg_date: string | null
          registered_at: string | null
          registration_id: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_rows: {
        Args: { p_offset: number; p_rows: Json; p_table: string }
        Returns: number
      }
      is_editor: { Args: { _user_id: string }; Returns: boolean }
      metrics_daily: {
        Args: { p_campaign?: string }
        Returns: {
          attended: number
          d: string
          identified: number
          reach: number
          registrations: number
          spend: number
        }[]
      }
      metrics_summary: {
        Args: { p_campaign?: string; p_from?: string; p_to?: string }
        Returns: Json
      }
      plan_summary: { Args: never; Returns: Json }
      registration_pace: {
        Args: never
        Returns: {
          cumulative: number
          days_before: number
          pct: number
        }[]
      }
      reset_source_data: { Args: never; Returns: undefined }
      safe_date: { Args: { t: string }; Returns: string }
      safe_num: { Args: { t: string }; Returns: number }
      safe_ts: { Args: { t: string }; Returns: string }
      target_on: { Args: { p_at?: string; p_field: string }; Returns: number }
    }
    Enums: {
      app_role: "admin" | "manager" | "member"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      app_role: ["admin", "manager", "member"],
    },
  },
} as const
