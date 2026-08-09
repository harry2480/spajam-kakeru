export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      bets: {
        Row: {
          amount: number;
          bettor_id: string;
          created_at: string;
          declaration_id: string;
          id: string;
          side: Database["public"]["Enums"]["bet_side"];
          transaction_id: string;
        };
        Insert: {
          amount: number;
          bettor_id: string;
          created_at?: string;
          declaration_id: string;
          id?: string;
          side: Database["public"]["Enums"]["bet_side"];
          transaction_id: string;
        };
        Update: {
          amount?: number;
          bettor_id?: string;
          created_at?: string;
          declaration_id?: string;
          id?: string;
          side?: Database["public"]["Enums"]["bet_side"];
          transaction_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bets_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: false;
            referencedRelation: "declaration_cards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bets_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: false;
            referencedRelation: "declarations";
            referencedColumns: ["id"];
          },
        ];
      };
      declaration_results: {
        Row: {
          declaration_id: string;
          outcome: Database["public"]["Enums"]["declaration_outcome"];
          settled_at: string;
          settlement_reason: string;
          settlement_source: string;
          top_do_bettor_id: string | null;
          top_no_bettor_id: string | null;
          transaction_id: string;
          winning_side: Database["public"]["Enums"]["bet_side"];
        };
        Insert: {
          declaration_id: string;
          outcome: Database["public"]["Enums"]["declaration_outcome"];
          settled_at?: string;
          settlement_reason: string;
          settlement_source: string;
          top_do_bettor_id?: string | null;
          top_no_bettor_id?: string | null;
          transaction_id: string;
          winning_side: Database["public"]["Enums"]["bet_side"];
        };
        Update: {
          declaration_id?: string;
          outcome?: Database["public"]["Enums"]["declaration_outcome"];
          settled_at?: string;
          settlement_reason?: string;
          settlement_source?: string;
          top_do_bettor_id?: string | null;
          top_no_bettor_id?: string | null;
          transaction_id?: string;
          winning_side?: Database["public"]["Enums"]["bet_side"];
        };
        Relationships: [
          {
            foreignKeyName: "declaration_results_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: true;
            referencedRelation: "declaration_cards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "declaration_results_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: true;
            referencedRelation: "declarations";
            referencedColumns: ["id"];
          },
        ];
      };
      declaration_stats: {
        Row: {
          created_at: string;
          declaration_id: string;
          do_count: number;
          do_points: number;
          no_count: number;
          no_points: number;
          updated_at: string;
          version: number;
        };
        Insert: {
          created_at?: string;
          declaration_id: string;
          do_count: number;
          do_points: number;
          no_count: number;
          no_points: number;
          updated_at?: string;
          version: number;
        };
        Update: {
          created_at?: string;
          declaration_id?: string;
          do_count?: number;
          do_points?: number;
          no_count?: number;
          no_points?: number;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "declaration_stats_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: true;
            referencedRelation: "declaration_cards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "declaration_stats_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: true;
            referencedRelation: "declarations";
            referencedColumns: ["id"];
          },
        ];
      };
      declarations: {
        Row: {
          body: string;
          created_at: string;
          deadline_kind: Database["public"]["Enums"]["declaration_deadline_kind"];
          do_account_id: string;
          due_at: string;
          id: string;
          no_account_id: string;
          owner_id: string;
          proof_requirement: string;
          published_at: string | null;
          review_reason_code: string | null;
          review_summary: string | null;
          reviewed_at: string | null;
          settled_at: string | null;
          status: Database["public"]["Enums"]["declaration_state"];
        };
        Insert: {
          body: string;
          created_at?: string;
          deadline_kind: Database["public"]["Enums"]["declaration_deadline_kind"];
          do_account_id: string;
          due_at: string;
          id?: string;
          no_account_id: string;
          owner_id: string;
          proof_requirement?: string;
          published_at?: string | null;
          review_reason_code?: string | null;
          review_summary?: string | null;
          reviewed_at?: string | null;
          settled_at?: string | null;
          status?: Database["public"]["Enums"]["declaration_state"];
        };
        Update: {
          body?: string;
          created_at?: string;
          deadline_kind?: Database["public"]["Enums"]["declaration_deadline_kind"];
          do_account_id?: string;
          due_at?: string;
          id?: string;
          no_account_id?: string;
          owner_id?: string;
          proof_requirement?: string;
          published_at?: string | null;
          review_reason_code?: string | null;
          review_summary?: string | null;
          reviewed_at?: string | null;
          settled_at?: string | null;
          status?: Database["public"]["Enums"]["declaration_state"];
        };
        Relationships: [];
      };
      evidence_submissions: {
        Row: {
          bucket_id: string;
          declaration_id: string;
          id: string;
          mime_type: string;
          owner_id: string;
          size_bytes: number;
          storage_path: string;
          submitted_at: string;
        };
        Insert: {
          bucket_id?: string;
          declaration_id: string;
          id?: string;
          mime_type: string;
          owner_id: string;
          size_bytes: number;
          storage_path: string;
          submitted_at?: string;
        };
        Update: {
          bucket_id?: string;
          declaration_id?: string;
          id?: string;
          mime_type?: string;
          owner_id?: string;
          size_bytes?: number;
          storage_path?: string;
          submitted_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "evidence_submissions_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: true;
            referencedRelation: "declaration_cards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "evidence_submissions_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: true;
            referencedRelation: "declarations";
            referencedColumns: ["id"];
          },
        ];
      };
      journal_reaction_stats: {
        Row: {
          cheer_count: number;
          created_at: string;
          doubt_count: number;
          free_count: number;
          journal_id: string;
          trust_count: number;
          updated_at: string;
          version: number;
        };
        Insert: {
          cheer_count?: number;
          created_at?: string;
          doubt_count?: number;
          free_count?: number;
          journal_id: string;
          trust_count?: number;
          updated_at?: string;
          version?: number;
        };
        Update: {
          cheer_count?: number;
          created_at?: string;
          doubt_count?: number;
          free_count?: number;
          journal_id?: string;
          trust_count?: number;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "journal_reaction_stats_journal_id_fkey";
            columns: ["journal_id"];
            isOneToOne: true;
            referencedRelation: "declaration_journals";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "journal_reaction_stats_journal_id_fkey";
            columns: ["journal_id"];
            isOneToOne: true;
            referencedRelation: "journals";
            referencedColumns: ["id"];
          },
        ];
      };
      journal_reactions: {
        Row: {
          created_at: string;
          journal_id: string;
          reaction: Database["public"]["Enums"]["journal_reaction_kind"];
          reactor_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          journal_id: string;
          reaction: Database["public"]["Enums"]["journal_reaction_kind"];
          reactor_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          journal_id?: string;
          reaction?: Database["public"]["Enums"]["journal_reaction_kind"];
          reactor_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "journal_reactions_journal_id_fkey";
            columns: ["journal_id"];
            isOneToOne: false;
            referencedRelation: "declaration_journals";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "journal_reactions_journal_id_fkey";
            columns: ["journal_id"];
            isOneToOne: false;
            referencedRelation: "journals";
            referencedColumns: ["id"];
          },
        ];
      };
      journals: {
        Row: {
          body: string;
          created_at: string;
          declaration_id: string;
          id: string;
          journal_date_jst: string | null;
          owner_id: string;
          version: number;
        };
        Insert: {
          body: string;
          created_at?: string;
          declaration_id: string;
          id?: string;
          journal_date_jst?: string | null;
          owner_id: string;
          version?: number;
        };
        Update: {
          body?: string;
          created_at?: string;
          declaration_id?: string;
          id?: string;
          journal_date_jst?: string | null;
          owner_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "journals_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: false;
            referencedRelation: "declaration_cards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "journals_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: false;
            referencedRelation: "declarations";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          handle: string;
          id: string;
        };
        Insert: {
          created_at?: string;
          handle: string;
          id: string;
        };
        Update: {
          created_at?: string;
          handle?: string;
          id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      // 20260809002700_todo8_rankings.sql の 2 view。
      // pnpm backend:types は稼働中の DB を要るため、次に再生成するまでは手で維持する。
      bettor_rankings: {
        Row: {
          handle: string | null;
          hit_bets: number | null;
          hit_rate: number | null;
          settled_bets: number | null;
        };
        Relationships: [];
      };
      owner_rankings: {
        Row: {
          achieved_declarations: number | null;
          achievement_rate: number | null;
          current_streak: number | null;
          handle: string | null;
          settled_declarations: number | null;
        };
        Relationships: [];
      };
      declaration_cards: {
        Row: {
          body: string | null;
          created_at: string | null;
          deadline_kind: Database["public"]["Enums"]["declaration_deadline_kind"] | null;
          do_count: number | null;
          do_points: number | null;
          due_at: string | null;
          id: string | null;
          no_count: number | null;
          no_points: number | null;
          owner_handle: string | null;
          proof_requirement: string | null;
          published_at: string | null;
          reviewed_at: string | null;
          status: Database["public"]["Enums"]["declaration_state"] | null;
          version: number | null;
        };
        Relationships: [];
      };
      declaration_journals: {
        Row: {
          body: string | null;
          caller_reaction: string | null;
          cheer_count: number | null;
          created_at: string | null;
          declaration_id: string | null;
          declaration_status: Database["public"]["Enums"]["declaration_state"] | null;
          doubt_count: number | null;
          free_count: number | null;
          id: string | null;
          journal_date_jst: string | null;
          owner_handle: string | null;
          trust_count: number | null;
          version: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "journals_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: false;
            referencedRelation: "declaration_cards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "journals_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: false;
            referencedRelation: "declarations";
            referencedColumns: ["id"];
          },
        ];
      };
      my_bets: {
        Row: {
          amount: number | null;
          created_at: string | null;
          declaration_id: string | null;
          side: Database["public"]["Enums"]["bet_side"] | null;
        };
        Insert: {
          amount?: number | null;
          created_at?: string | null;
          declaration_id?: string | null;
          side?: Database["public"]["Enums"]["bet_side"] | null;
        };
        Update: {
          amount?: number | null;
          created_at?: string | null;
          declaration_id?: string | null;
          side?: Database["public"]["Enums"]["bet_side"] | null;
        };
        Relationships: [
          {
            foreignKeyName: "bets_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: false;
            referencedRelation: "declaration_cards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bets_declaration_id_fkey";
            columns: ["declaration_id"];
            isOneToOne: false;
            referencedRelation: "declarations";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      backend_healthcheck: { Args: never; Returns: string };
      bootstrap_points: { Args: { p_request_id: string }; Returns: Json };
      create_reviewed_declaration: {
        Args: {
          p_actor_id: string;
          p_body: string;
          p_deadline_kind: string;
          p_request_id: string;
        };
        Returns: Json;
      };
      get_my_profile: { Args: never; Returns: Json };
      place_bet: {
        Args: {
          p_amount: number;
          p_declaration_id: string;
          p_request_id: string;
          p_side: string;
        };
        Returns: Json;
      };
      post_journal: {
        Args: { p_body: string; p_declaration_id: string; p_request_id: string };
        Returns: Json;
      };
      publish_declaration: {
        Args: { p_declaration_id: string; p_request_id: string };
        Returns: Json;
      };
      react_to_journal: {
        Args: { p_journal_id: string; p_reaction: string; p_request_id: string };
        Returns: Json;
      };
      settle_declaration: {
        Args: {
          p_declaration_id: string;
          p_outcome: string;
          p_reason: string;
          p_request_id: string;
        };
        Returns: Json;
      };
      submit_evidence: {
        Args: {
          p_declaration_id: string;
          p_object_path: string;
          p_request_id: string;
        };
        Returns: Json;
      };
      update_my_profile_handle: { Args: { p_handle: string }; Returns: Json };
    };
    Enums: {
      bet_side: "do" | "no";
      declaration_deadline_kind: "in_3_days" | "this_sunday_2359_jst" | "end_of_month_jst";
      declaration_outcome: "achieved" | "failed";
      declaration_state:
        | "draft_review"
        | "rejected"
        | "approved"
        | "open"
        | "evidence_submitted"
        | "settled";
      journal_reaction_kind: "cheer" | "doubt" | "free" | "trust";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      bet_side: ["do", "no"],
      declaration_deadline_kind: ["in_3_days", "this_sunday_2359_jst", "end_of_month_jst"],
      declaration_outcome: ["achieved", "failed"],
      declaration_state: [
        "draft_review",
        "rejected",
        "approved",
        "open",
        "evidence_submitted",
        "settled",
      ],
      journal_reaction_kind: ["cheer", "doubt", "free", "trust"],
    },
  },
} as const;
