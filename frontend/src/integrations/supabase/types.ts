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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      abandoned_checkouts: {
        Row: {
          address: string | null
          cart_data: Json | null
          converted_order_id: string | null
          created_at: string
          device_id: string | null
          id: string
          is_recovered: boolean
          name: string | null
          phone: string
          shipping_zone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          cart_data?: Json | null
          converted_order_id?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          is_recovered?: boolean
          name?: string | null
          phone: string
          shipping_zone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          cart_data?: Json | null
          converted_order_id?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          is_recovered?: boolean
          name?: string | null
          phone?: string
          shipping_zone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "abandoned_checkouts_converted_order_id_fkey"
            columns: ["converted_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_logs: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          entity_id: string | null
          entity_type: string | null
          id: string
          user_email: string | null
          user_id: string | null
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          user_email?: string | null
          user_id?: string | null
          user_name?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          user_email?: string | null
          user_id?: string | null
          user_name?: string | null
        }
        Relationships: []
      }
      ad_consent_choices: {
        Row: {
          advertising: boolean
          created_at: string
          id: string
          matching: boolean
          notice_version: string
          region: string
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          advertising: boolean
          created_at?: string
          id?: string
          matching: boolean
          notice_version: string
          region: string
          visitor_id: string
        }
        Update: {
          advertising?: boolean
          created_at?: string
          id?: string
          matching?: boolean
          notice_version?: string
          region?: string
          visitor_id?: string
        }
        Relationships: []
      }
      announcement_bar: {
        Row: {
          bg_color: string | null
          created_at: string
          id: string
          is_active: boolean
          text: string | null
          text_color: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bg_color?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          text?: string | null
          text_color?: string | null
          updated_at?: string
        }
        Update: {
          bg_color?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          text?: string | null
          text_color?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      banners: {
        Row: {
          created_at: string
          id: string
          image_url: string
          is_active: boolean
          link_url: string | null
          sort_order: number
          subtitle_en: string | null
          title_en: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          image_url: string
          is_active?: boolean
          link_url?: string | null
          sort_order?: number
          subtitle_en?: string | null
          title_en?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string
          is_active?: boolean
          link_url?: string | null
          sort_order?: number
          subtitle_en?: string | null
          title_en?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      blocked_entries: {
        Row: {
          created_at: string
          id: string
          reason: string | null
          type: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason?: string | null
          type: string
          value: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string | null
          type?: string
          value?: string
        }
        Relationships: []
      }
      brands: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          logo_url: string | null
          name: string
          slug: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name: string
          slug: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name?: string
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          id: string
          image_url: string | null
          is_active: boolean
          name_en: string
          parent_id: string | null
          slug: string
          sort_order: number
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          name_en: string
          parent_id?: string | null
          slug: string
          sort_order?: number
          type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          name_en?: string
          parent_id?: string | null
          slug?: string
          sort_order?: number
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      colors: {
        Row: {
          created_at: string
          hex_code: string
          id: string
          is_active: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hex_code?: string
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          created_at?: string
          hex_code?: string
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: []
      }
      contact_messages: {
        Row: {
          created_at: string
          email: string | null
          id: string
          is_read: boolean
          message: string
          name: string
          phone: string | null
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          is_read?: boolean
          message: string
          name: string
          phone?: string | null
          subject?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          is_read?: boolean
          message?: string
          name?: string
          phone?: string | null
          subject?: string | null
        }
        Relationships: []
      }
      courier_sync_runs: {
        Row: {
          checked: number | null
          created_at: string
          errors: number | null
          id: string
          token: string
          updated: number | null
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          checked?: number | null
          created_at?: string
          errors?: number | null
          id?: string
          token?: string
          updated?: number | null
          used_at?: string | null
        }
        Update: {
          checked?: number | null
          created_at?: string
          errors?: number | null
          id?: string
          token?: string
          updated?: number | null
          used_at?: string | null
        }
        Relationships: []
      }
      courier_tracking_events: {
        Row: {
          consignment_id: string | null
          dedupe_key: string
          event_at: string
          id: string
          message: string | null
          normalized_status: string
          order_id: string
          provider: string
          raw_payload: Json | null
          raw_status: string
          received_at: string
          recorded_by: string | null
          source: string
          tracking_code: string | null
        }
        ComputedFields: never
        Insert: {
          consignment_id?: string | null
          dedupe_key: string
          event_at?: string
          id?: string
          message?: string | null
          normalized_status: string
          order_id: string
          provider: string
          raw_payload?: Json | null
          raw_status: string
          received_at?: string
          recorded_by?: string | null
          source: string
          tracking_code?: string | null
        }
        Update: {
          consignment_id?: string | null
          dedupe_key?: string
          event_at?: string
          id?: string
          message?: string | null
          normalized_status?: string
          order_id?: string
          provider?: string
          raw_payload?: Json | null
          raw_status?: string
          received_at?: string
          recorded_by?: string | null
          source?: string
          tracking_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "courier_tracking_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      couriers: {
        Row: {
          api_key: string | null
          api_secret: string | null
          code: string
          created_at: string
          id: string
          is_active: boolean
          location: string | null
          name: string
          updated_at: string | null
          webhook_secret: string | null
        }
        ComputedFields: never
        Insert: {
          api_key?: string | null
          api_secret?: string | null
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          location?: string | null
          name: string
          updated_at?: string | null
          webhook_secret?: string | null
        }
        Update: {
          api_key?: string | null
          api_secret?: string | null
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          location?: string | null
          name?: string
          updated_at?: string | null
          webhook_secret?: string | null
        }
        Relationships: []
      }
      customer_auth_tokens: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          is_used: boolean
          otp_code: string
          phone: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          is_used?: boolean
          otp_code: string
          phone: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          is_used?: boolean
          otp_code?: string
          phone?: string
        }
        Relationships: []
      }
      customer_otps: {
        Row: {
          attempts: number
          created_at: string
          expires_at: string
          id: string
          otp_code: string
          phone: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          expires_at: string
          id?: string
          otp_code: string
          phone: string
          verified?: boolean
        }
        Update: {
          attempts?: number
          created_at?: string
          expires_at?: string
          id?: string
          otp_code?: string
          phone?: string
          verified?: boolean
        }
        Relationships: []
      }
      customers: {
        Row: {
          address: string | null
          area: string | null
          block_reason: string | null
          cancelled_orders: number
          city: string | null
          created_at: string
          deleted_at: string | null
          email: string | null
          id: string
          ip_address: string | null
          is_blocked: boolean
          is_deleted: boolean
          name: string
          notes: string | null
          phone: string
          risk_score: number
          successful_orders: number
          total_orders: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          area?: string | null
          block_reason?: string | null
          cancelled_orders?: number
          city?: string | null
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          ip_address?: string | null
          is_blocked?: boolean
          is_deleted?: boolean
          name: string
          notes?: string | null
          phone: string
          risk_score?: number
          successful_orders?: number
          total_orders?: number
          updated_at?: string
        }
        Update: {
          address?: string | null
          area?: string | null
          block_reason?: string | null
          cancelled_orders?: number
          city?: string | null
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          ip_address?: string | null
          is_blocked?: boolean
          is_deleted?: boolean
          name?: string
          notes?: string | null
          phone?: string
          risk_score?: number
          successful_orders?: number
          total_orders?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_logs: {
        Row: {
          category: string
          created_at: string
          error: string | null
          id: string
          provider_id: string | null
          status: string
          subject: string
          to_email: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          error?: string | null
          id?: string
          provider_id?: string | null
          status?: string
          subject: string
          to_email: string
        }
        Update: {
          category?: string
          created_at?: string
          error?: string | null
          id?: string
          provider_id?: string | null
          status?: string
          subject?: string
          to_email?: string
        }
        Relationships: []
      }
      email_settings: {
        Row: {
          created_at: string
          enabled: boolean
          from_email: string | null
          from_name: string
          id: string
          provider: string
          reply_to: string | null
          resend_api_key: string | null
          send_order_updates: boolean
          send_password_reset: boolean
          send_reseller_notices: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          from_email?: string | null
          from_name?: string
          id?: string
          provider?: string
          reply_to?: string | null
          resend_api_key?: string | null
          send_order_updates?: boolean
          send_password_reset?: boolean
          send_reseller_notices?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          from_email?: string | null
          from_name?: string
          id?: string
          provider?: string
          reply_to?: string | null
          resend_api_key?: string | null
          send_order_updates?: boolean
          send_password_reset?: boolean
          send_reseller_notices?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      expense_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          is_recurring: boolean | null
          name: string
          name_en: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_recurring?: boolean | null
          name: string
          name_en?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_recurring?: boolean | null
          name?: string
          name_en?: string | null
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number
          category_id: string | null
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          expense_date: string | null
          id: string
          is_paid: boolean | null
          notes: string | null
          payment_method: string | null
          reference: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          description?: string | null
          expense_date?: string | null
          id?: string
          is_paid?: boolean | null
          notes?: string | null
          payment_method?: string | null
          reference?: string | null
          updated_at?: string | null
        }
        Update: {
          amount?: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          description?: string | null
          expense_date?: string | null
          id?: string
          is_paid?: boolean | null
          notes?: string | null
          payment_method?: string | null
          reference?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      footer_links: {
        Row: {
          created_at: string
          group_name_en: string
          id: string
          is_active: boolean | null
          sort_order: number
          title_en: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_name_en?: string
          id?: string
          is_active?: boolean | null
          sort_order?: number
          title_en: string
          url: string
        }
        Update: {
          created_at?: string
          group_name_en?: string
          id?: string
          is_active?: boolean | null
          sort_order?: number
          title_en?: string
          url?: string
        }
        Relationships: []
      }
      footer_settings: {
        Row: {
          about_text_en: string | null
          contact_address: string | null
          contact_email: string | null
          contact_phone: string | null
          copyright_text_en: string | null
          created_at: string
          facebook_url: string | null
          id: string
          instagram_url: string | null
          payment_methods: string | null
          tiktok_url: string | null
          updated_at: string
          whatsapp_message: string | null
          whatsapp_number: string | null
          youtube_url: string | null
        }
        ComputedFields: never
        Insert: {
          about_text_en?: string | null
          contact_address?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          copyright_text_en?: string | null
          created_at?: string
          facebook_url?: string | null
          id?: string
          instagram_url?: string | null
          payment_methods?: string | null
          tiktok_url?: string | null
          updated_at?: string
          whatsapp_message?: string | null
          whatsapp_number?: string | null
          youtube_url?: string | null
        }
        Update: {
          about_text_en?: string | null
          contact_address?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          copyright_text_en?: string | null
          created_at?: string
          facebook_url?: string | null
          id?: string
          instagram_url?: string | null
          payment_methods?: string | null
          tiktok_url?: string | null
          updated_at?: string
          whatsapp_message?: string | null
          whatsapp_number?: string | null
          youtube_url?: string | null
        }
        Relationships: []
      }
      fraud_check_cache: {
        Row: {
          cached_at: string | null
          checked_at: string
          courier_data: Json | null
          created_at: string
          expires_at: string | null
          failed_deliveries: number
          id: string
          is_fallback: boolean | null
          phone: string
          rating: number
          source: string | null
          successful_deliveries: number
          total_deliveries: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          cached_at?: string | null
          checked_at?: string
          courier_data?: Json | null
          created_at?: string
          expires_at?: string | null
          failed_deliveries?: number
          id?: string
          is_fallback?: boolean | null
          phone: string
          rating?: number
          source?: string | null
          successful_deliveries?: number
          total_deliveries?: number
          updated_at?: string | null
        }
        Update: {
          cached_at?: string | null
          checked_at?: string
          courier_data?: Json | null
          created_at?: string
          expires_at?: string | null
          failed_deliveries?: number
          id?: string
          is_fallback?: boolean | null
          phone?: string
          rating?: number
          source?: string | null
          successful_deliveries?: number
          total_deliveries?: number
          updated_at?: string | null
        }
        Relationships: []
      }
      homepage_sections: {
        Row: {
          created_at: string
          id: string
          is_visible: boolean
          section_key: string
          settings: Json | null
          sort_order: number
          subtitle_en: string | null
          title_en: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_visible?: boolean
          section_key: string
          settings?: Json | null
          sort_order?: number
          subtitle_en?: string | null
          title_en?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_visible?: boolean
          section_key?: string
          settings?: Json | null
          sort_order?: number
          subtitle_en?: string | null
          title_en?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      income_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          name_en: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          name_en?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          name_en?: string | null
        }
        Relationships: []
      }
      incomes: {
        Row: {
          amount: number
          category_id: string | null
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          id: string
          income_date: string | null
          notes: string | null
          reference: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          description?: string | null
          id?: string
          income_date?: string | null
          notes?: string | null
          reference?: string | null
          updated_at?: string | null
        }
        Update: {
          amount?: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          description?: string | null
          id?: string
          income_date?: string | null
          notes?: string | null
          reference?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incomes_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "income_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          created_at: string
          id: string
          idempotency_key: string
          note: string | null
          product_id: string | null
          quantity: number
          return_id: string | null
          return_item_id: string | null
          source_order_id: string | null
          stock_after: number | null
          stock_before: number | null
          stock_bucket: string
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          id?: string
          idempotency_key: string
          note?: string | null
          product_id?: string | null
          quantity: number
          return_id?: string | null
          return_item_id?: string | null
          source_order_id?: string | null
          stock_after?: number | null
          stock_before?: number | null
          stock_bucket?: string
          variant_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string
          note?: string | null
          product_id?: string | null
          quantity?: number
          return_id?: string | null
          return_item_id?: string | null
          source_order_id?: string | null
          stock_after?: number | null
          stock_before?: number | null
          stock_bucket?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "order_returns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_return_item_id_fkey"
            columns: ["return_item_id"]
            isOneToOne: false
            referencedRelation: "order_return_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_source_order_id_fkey"
            columns: ["source_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      manual_payment_methods: {
        Row: {
          account_type: string
          allow_screenshot: boolean
          created_at: string
          id: string
          instructions_bn: string | null
          is_enabled: boolean
          logo_url: string | null
          name: string
          payment_number: string
          require_sender_number: boolean
          require_transaction_id: boolean
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_type?: string
          allow_screenshot?: boolean
          created_at?: string
          id?: string
          instructions_bn?: string | null
          is_enabled?: boolean
          logo_url?: string | null
          name: string
          payment_number: string
          require_sender_number?: boolean
          require_transaction_id?: boolean
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          account_type?: string
          allow_screenshot?: boolean
          created_at?: string
          id?: string
          instructions_bn?: string | null
          is_enabled?: boolean
          logo_url?: string | null
          name?: string
          payment_number?: string
          require_sender_number?: boolean
          require_transaction_id?: boolean
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      menu_items: {
        Row: {
          created_at: string
          id: string
          is_active: boolean | null
          menu_id: string
          parent_id: string | null
          sort_order: number
          title_en: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean | null
          menu_id: string
          parent_id?: string | null
          sort_order?: number
          title_en: string
          url: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean | null
          menu_id?: string
          parent_id?: string | null
          sort_order?: number
          title_en?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "menus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      menus: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          location: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          location?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          location?: string
          name?: string
        }
        Relationships: []
      }
      meta_event_logs: {
        Row: {
          created_at: string
          event_id: string | null
          event_name: string
          http_status: number | null
          id: string
          order_id: string
          response: Json | null
          result: string
          trigger: string | null
          value: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id?: string | null
          event_name?: string
          http_status?: number | null
          id?: string
          order_id: string
          response?: Json | null
          result: string
          trigger?: string | null
          value?: number | null
        }
        Update: {
          created_at?: string
          event_id?: string | null
          event_name?: string
          http_status?: number | null
          id?: string
          order_id?: string
          response?: Json | null
          result?: string
          trigger?: string | null
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "meta_event_logs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_tracking_config: {
        Row: {
          access_token: string | null
          created_at: string
          id: string
          is_enabled: boolean | null
          pixel_id: string | null
          test_event_code: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          created_at?: string
          id?: string
          is_enabled?: boolean | null
          pixel_id?: string | null
          test_event_code?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          created_at?: string
          id?: string
          is_enabled?: boolean | null
          pixel_id?: string | null
          test_event_code?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      newsletter_subscribers: {
        Row: {
          email: string
          id: string
          subscribed_at: string
        }
        ComputedFields: never
        Insert: {
          email: string
          id?: string
          subscribed_at?: string
        }
        Update: {
          email?: string
          id?: string
          subscribed_at?: string
        }
        Relationships: []
      }
      order_advance_payments: {
        Row: {
          admin_note: string | null
          created_at: string
          customer_id: string | null
          customer_note: string | null
          id: string
          order_id: string
          payment_method_id: string | null
          rejection_reason: string | null
          required_amount: number
          screenshot_url: string | null
          sender_mobile: string | null
          submitted_at: string | null
          transaction_id: string | null
          updated_at: string
          verification_status: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          created_at?: string
          customer_id?: string | null
          customer_note?: string | null
          id?: string
          order_id: string
          payment_method_id?: string | null
          rejection_reason?: string | null
          required_amount?: number
          screenshot_url?: string | null
          sender_mobile?: string | null
          submitted_at?: string | null
          transaction_id?: string | null
          updated_at?: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          admin_note?: string | null
          created_at?: string
          customer_id?: string | null
          customer_note?: string | null
          id?: string
          order_id?: string
          payment_method_id?: string | null
          rejection_reason?: string | null
          required_amount?: number
          screenshot_url?: string | null
          sender_mobile?: string | null
          submitted_at?: string | null
          transaction_id?: string | null
          updated_at?: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: []
      }
      order_courier_notes: {
        Row: {
          courier_status: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          follow_up_at: string | null
          id: string
          note: string
          occurred_at: string | null
          order_id: string
          provider: string | null
          provider_event_id: string | null
          reason: string | null
          requires_follow_up: boolean
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          resolved_by_name: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          courier_status?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          follow_up_at?: string | null
          id?: string
          note: string
          occurred_at?: string | null
          order_id: string
          provider?: string | null
          provider_event_id?: string | null
          reason?: string | null
          requires_follow_up?: boolean
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          resolved_by_name?: string | null
          source?: string
        }
        Update: {
          courier_status?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          follow_up_at?: string | null
          id?: string
          note?: string
          occurred_at?: string | null
          order_id?: string
          provider?: string | null
          provider_event_id?: string | null
          reason?: string | null
          requires_follow_up?: boolean
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          resolved_by_name?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_courier_notes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_courier_notes_provider_event_id_fkey"
            columns: ["provider_event_id"]
            isOneToOne: false
            referencedRelation: "courier_tracking_events"
            referencedColumns: ["id"]
          },
        ]
      }
      order_events: {
        Row: {
          actor_id: string | null
          actor_name: string | null
          created_at: string
          event_type: string
          field: string | null
          from_value: string | null
          id: string
          metadata: Json | null
          note: string | null
          order_id: string
          reason: string | null
          source: string
          to_value: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          event_type: string
          field?: string | null
          from_value?: string | null
          id?: string
          metadata?: Json | null
          note?: string | null
          order_id: string
          reason?: string | null
          source?: string
          to_value?: string | null
        }
        Update: {
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          event_type?: string
          field?: string | null
          from_value?: string | null
          id?: string
          metadata?: Json | null
          note?: string | null
          order_id?: string
          reason?: string | null
          source?: string
          to_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          color: string | null
          cost_price: number | null
          created_at: string
          gift_for_item_id: string | null
          id: string
          is_free_gift: boolean
          order_id: string
          product_id: string | null
          product_name: string
          product_price: number
          quantity: number
          size: string | null
          total: number
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          cost_price?: number | null
          created_at?: string
          gift_for_item_id?: string | null
          id?: string
          is_free_gift?: boolean
          order_id: string
          product_id?: string | null
          product_name: string
          product_price?: number
          quantity?: number
          size?: string | null
          total?: number
        }
        Update: {
          color?: string | null
          cost_price?: number | null
          created_at?: string
          gift_for_item_id?: string | null
          id?: string
          is_free_gift?: boolean
          order_id?: string
          product_id?: string | null
          product_name?: string
          product_price?: number
          quantity?: number
          size?: string | null
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      order_limit_notifications: {
        Row: {
          created_at: string
          customer_name: string | null
          id: string
          is_sent: boolean
          notify_at: string
          phone: string
          sent_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_name?: string | null
          id?: string
          is_sent?: boolean
          notify_at: string
          phone: string
          sent_at?: string | null
        }
        Update: {
          created_at?: string
          customer_name?: string | null
          id?: string
          is_sent?: boolean
          notify_at?: string
          phone?: string
          sent_at?: string | null
        }
        Relationships: []
      }
      order_return_items: {
        Row: {
          accessories_complete: boolean | null
          color: string | null
          created_at: string
          damage_details: string | null
          damaged_qty: number
          disposition_applied_at: string | null
          disputed_qty: number
          expected_qty: number
          id: string
          inspected_at: string | null
          inspected_by: string | null
          inspected_by_name: string | null
          missing_parts: string | null
          missing_qty: number
          notes: string | null
          order_item_id: string
          outcome: string | null
          packaging_condition: string | null
          photos: string[]
          product_condition: string | null
          product_id: string | null
          product_name: string
          quarantine_qty: number
          received_qty: number | null
          restock_qty: number
          return_id: string
          size: string | null
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          accessories_complete?: boolean | null
          color?: string | null
          created_at?: string
          damage_details?: string | null
          damaged_qty?: number
          disposition_applied_at?: string | null
          disputed_qty?: number
          expected_qty: number
          id?: string
          inspected_at?: string | null
          inspected_by?: string | null
          inspected_by_name?: string | null
          missing_parts?: string | null
          missing_qty?: number
          notes?: string | null
          order_item_id: string
          outcome?: string | null
          packaging_condition?: string | null
          photos?: string[]
          product_condition?: string | null
          product_id?: string | null
          product_name: string
          quarantine_qty?: number
          received_qty?: number | null
          restock_qty?: number
          return_id: string
          size?: string | null
          variant_id?: string | null
        }
        Update: {
          accessories_complete?: boolean | null
          color?: string | null
          created_at?: string
          damage_details?: string | null
          damaged_qty?: number
          disposition_applied_at?: string | null
          disputed_qty?: number
          expected_qty?: number
          id?: string
          inspected_at?: string | null
          inspected_by?: string | null
          inspected_by_name?: string | null
          missing_parts?: string | null
          missing_qty?: number
          notes?: string | null
          order_item_id?: string
          outcome?: string | null
          packaging_condition?: string | null
          photos?: string[]
          product_condition?: string | null
          product_id?: string | null
          product_name?: string
          quarantine_qty?: number
          received_qty?: number | null
          restock_qty?: number
          return_id?: string
          size?: string | null
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_return_items_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_return_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_return_items_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "order_returns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_return_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_returns: {
        Row: {
          created_at: string
          disposition_applied_at: string | null
          disposition_by: string | null
          id: string
          initiated_source: string
          order_id: string
          packaging_condition: string | null
          reason: string | null
          receive_note: string | null
          received_at: string | null
          received_by: string | null
          received_by_name: string | null
          return_tracking: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          disposition_applied_at?: string | null
          disposition_by?: string | null
          id?: string
          initiated_source?: string
          order_id: string
          packaging_condition?: string | null
          reason?: string | null
          receive_note?: string | null
          received_at?: string | null
          received_by?: string | null
          received_by_name?: string | null
          return_tracking?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          disposition_applied_at?: string | null
          disposition_by?: string | null
          id?: string
          initiated_source?: string
          order_id?: string
          packaging_condition?: string | null
          reason?: string | null
          receive_note?: string | null
          received_at?: string | null
          received_by?: string | null
          received_by_name?: string | null
          return_tracking?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_returns_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_tracking: {
        Row: {
          client_ip: string | null
          consent_choice_id: string | null
          created_at: string
          event_source_url: string | null
          external_id: string | null
          fbc: string | null
          fbp: string | null
          order_id: string
          placed_event_id: string | null
          purchase_event_time: string | null
          purchase_response: Json | null
          purchase_sent_at: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          client_ip?: string | null
          consent_choice_id?: string | null
          created_at?: string
          event_source_url?: string | null
          external_id?: string | null
          fbc?: string | null
          fbp?: string | null
          order_id: string
          placed_event_id?: string | null
          purchase_event_time?: string | null
          purchase_response?: Json | null
          purchase_sent_at?: string | null
          user_agent?: string | null
        }
        Update: {
          client_ip?: string | null
          consent_choice_id?: string | null
          created_at?: string
          event_source_url?: string | null
          external_id?: string | null
          fbc?: string | null
          fbp?: string | null
          order_id?: string
          placed_event_id?: string | null
          purchase_event_time?: string | null
          purchase_response?: Json | null
          purchase_sent_at?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_tracking_consent_choice_id_fkey"
            columns: ["consent_choice_id"]
            isOneToOne: false
            referencedRelation: "ad_consent_choices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_tracking_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          admin_notes: string | null
          advance_payment_amount: number | null
          advance_payment_status: string
          advance_payment_zone: string | null
          consignment_id: string | null
          courier_charge_source: string | null
          courier_delivery_charge: number | null
          courier_id: string | null
          courier_last_sync_at: string | null
          courier_return_charge: number | null
          courier_status: string | null
          courier_status_at: string | null
          courier_status_raw: string | null
          created_at: string
          customer_address: string
          customer_id: string
          customer_name: string
          customer_phone: string
          deleted_at: string | null
          device_id: string | null
          discount_amount: number | null
          discount_note: string | null
          fulfillment_status: string
          has_open_exception: boolean
          held_at: string | null
          held_by_name: string | null
          hold_reason: string | null
          id: string
          invoice_share_token: string | null
          ip_address: string | null
          is_deleted: boolean
          is_flagged: boolean
          is_on_hold: boolean
          label_created_at: string | null
          last_activity_at: string | null
          notes: string | null
          order_number: string
          payment_status: string
          payment_transaction_id: string | null
          picked_up_at: string | null
          pickup_requested_at: string | null
          pickup_source: string | null
          pickup_status: string
          ready_to_ship_at: string | null
          requires_advance_payment: boolean
          reseller_base_amount: number | null
          reseller_id: string | null
          reseller_packaging_cost: number | null
          reseller_profit: number | null
          reseller_profit_state: string
          reseller_sale_amount: number | null
          return_status: string
          risk_score: number
          shipping_cost: number
          shipping_zone: string
          status: string
          subtotal: number
          total: number
          tracking_code: string | null
          updated_at: string
          courier_report_flags: Json | null
          order_has_pickup_evidence: boolean | null
        }
        ComputedFields: "courier_report_flags" | "order_has_pickup_evidence"
        Insert: {
          admin_notes?: string | null
          advance_payment_amount?: number | null
          advance_payment_status?: string
          advance_payment_zone?: string | null
          consignment_id?: string | null
          courier_charge_source?: string | null
          courier_delivery_charge?: number | null
          courier_id?: string | null
          courier_last_sync_at?: string | null
          courier_return_charge?: number | null
          courier_status?: string | null
          courier_status_at?: string | null
          courier_status_raw?: string | null
          created_at?: string
          customer_address: string
          customer_id: string
          customer_name: string
          customer_phone: string
          deleted_at?: string | null
          device_id?: string | null
          discount_amount?: number | null
          discount_note?: string | null
          fulfillment_status?: string
          has_open_exception?: boolean
          held_at?: string | null
          held_by_name?: string | null
          hold_reason?: string | null
          id?: string
          invoice_share_token?: string | null
          ip_address?: string | null
          is_deleted?: boolean
          is_flagged?: boolean
          is_on_hold?: boolean
          label_created_at?: string | null
          last_activity_at?: string | null
          notes?: string | null
          order_number: string
          payment_status?: string
          payment_transaction_id?: string | null
          picked_up_at?: string | null
          pickup_requested_at?: string | null
          pickup_source?: string | null
          pickup_status?: string
          ready_to_ship_at?: string | null
          requires_advance_payment?: boolean
          reseller_base_amount?: number | null
          reseller_id?: string | null
          reseller_packaging_cost?: number | null
          reseller_profit?: number | null
          reseller_profit_state?: string
          reseller_sale_amount?: number | null
          return_status?: string
          risk_score?: number
          shipping_cost?: number
          shipping_zone?: string
          status?: string
          subtotal?: number
          total?: number
          tracking_code?: string | null
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          advance_payment_amount?: number | null
          advance_payment_status?: string
          advance_payment_zone?: string | null
          consignment_id?: string | null
          courier_charge_source?: string | null
          courier_delivery_charge?: number | null
          courier_id?: string | null
          courier_last_sync_at?: string | null
          courier_return_charge?: number | null
          courier_status?: string | null
          courier_status_at?: string | null
          courier_status_raw?: string | null
          created_at?: string
          customer_address?: string
          customer_id?: string
          customer_name?: string
          customer_phone?: string
          deleted_at?: string | null
          device_id?: string | null
          discount_amount?: number | null
          discount_note?: string | null
          fulfillment_status?: string
          has_open_exception?: boolean
          held_at?: string | null
          held_by_name?: string | null
          hold_reason?: string | null
          id?: string
          invoice_share_token?: string | null
          ip_address?: string | null
          is_deleted?: boolean
          is_flagged?: boolean
          is_on_hold?: boolean
          label_created_at?: string | null
          last_activity_at?: string | null
          notes?: string | null
          order_number?: string
          payment_status?: string
          payment_transaction_id?: string | null
          picked_up_at?: string | null
          pickup_requested_at?: string | null
          pickup_source?: string | null
          pickup_status?: string
          ready_to_ship_at?: string | null
          requires_advance_payment?: boolean
          reseller_base_amount?: number | null
          reseller_id?: string | null
          reseller_packaging_cost?: number | null
          reseller_profit?: number | null
          reseller_profit_state?: string
          reseller_sale_amount?: number | null
          return_status?: string
          risk_score?: number
          shipping_cost?: number
          shipping_zone?: string
          status?: string
          subtotal?: number
          total?: number
          tracking_code?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "couriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_reseller_id_fkey"
            columns: ["reseller_id"]
            isOneToOne: false
            referencedRelation: "resellers"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          customer_id: string | null
          id: string
          method: string | null
          order_id: string | null
          status: string | null
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          customer_id?: string | null
          id?: string
          method?: string | null
          order_id?: string | null
          status?: string | null
          transaction_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          customer_id?: string | null
          id?: string
          method?: string | null
          order_id?: string | null
          status?: string | null
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          created_at: string
          group_name: string
          id: string
          key: string
          label: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_name?: string
          id?: string
          key: string
          label: string
        }
        Update: {
          created_at?: string
          group_name?: string
          id?: string
          key?: string
          label?: string
        }
        Relationships: []
      }
      pickup_batch_items: {
        Row: {
          batch_id: string
          created_at: string
          handed_over: boolean
          handed_over_at: string | null
          id: string
          order_id: string
          removed_at: string | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          handed_over?: boolean
          handed_over_at?: string | null
          id?: string
          order_id: string
          removed_at?: string | null
        }
        Update: {
          batch_id?: string
          created_at?: string
          handed_over?: boolean
          handed_over_at?: string | null
          id?: string
          order_id?: string
          removed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pickup_batch_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "pickup_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickup_batch_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      pickup_batches: {
        Row: {
          batch_number: string
          courier_id: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          handed_count: number
          handed_over_at: string | null
          handed_over_by: string | null
          handed_over_by_name: string | null
          id: string
          notes: string | null
          parcel_count: number
          pickup_date: string
          rider_name: string | null
          rider_phone: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_number: string
          courier_id?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          handed_count?: number
          handed_over_at?: string | null
          handed_over_by?: string | null
          handed_over_by_name?: string | null
          id?: string
          notes?: string | null
          parcel_count?: number
          pickup_date: string
          rider_name?: string | null
          rider_phone?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          batch_number?: string
          courier_id?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          handed_count?: number
          handed_over_at?: string | null
          handed_over_by?: string | null
          handed_over_by_name?: string | null
          id?: string
          notes?: string | null
          parcel_count?: number
          pickup_date?: string
          rider_name?: string | null
          rider_phone?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pickup_batches_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "couriers"
            referencedColumns: ["id"]
          },
        ]
      }
      product_categories: {
        Row: {
          category_id: string
          id: string
          product_id: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          id?: string
          product_id: string
        }
        Update: {
          category_id?: string
          id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_categories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_categories_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_images: {
        Row: {
          alt_text: string | null
          created_at: string
          id: string
          image_url: string
          product_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          created_at?: string
          id?: string
          image_url: string
          product_id: string
          sort_order?: number
        }
        Update: {
          alt_text?: string | null
          created_at?: string
          id?: string
          image_url?: string
          product_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_reseller_prices: {
        Row: {
          created_at: string
          product_id: string
          reseller_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          product_id: string
          reseller_price: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          product_id?: string
          reseller_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_reseller_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_reviews: {
        Row: {
          comment: string | null
          created_at: string
          customer_name: string
          customer_phone: string | null
          id: string
          is_approved: boolean
          product_id: string
          rating: number
          review_text: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          customer_name: string
          customer_phone?: string | null
          id?: string
          is_approved?: boolean
          product_id: string
          rating?: number
          review_text?: string | null
          updated_at?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string
          customer_name?: string
          customer_phone?: string | null
          id?: string
          is_approved?: boolean
          product_id?: string
          rating?: number
          review_text?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_sizes: {
        Row: {
          id: string
          product_id: string
          size: string
          stock: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          product_id: string
          size: string
          stock?: number
        }
        Update: {
          id?: string
          product_id?: string
          size?: string
          stock?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_sizes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_specifications: {
        Row: {
          created_at: string
          id: string
          product_id: string
          sort_order: number
          spec_key: string
          spec_value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          sort_order?: number
          spec_key: string
          spec_value: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          sort_order?: number
          spec_key?: string
          spec_value?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_specifications_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          color_id: string | null
          created_at: string
          id: string
          product_id: string
          size_id: string | null
          sku_suffix: string | null
          stock: number
        }
        ComputedFields: never
        Insert: {
          color_id?: string | null
          created_at?: string
          id?: string
          product_id: string
          size_id?: string | null
          sku_suffix?: string | null
          stock?: number
        }
        Update: {
          color_id?: string | null
          created_at?: string
          id?: string
          product_id?: string
          size_id?: string | null
          sku_suffix?: string | null
          stock?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_color_id_fkey"
            columns: ["color_id"]
            isOneToOne: false
            referencedRelation: "colors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_size_id_fkey"
            columns: ["size_id"]
            isOneToOne: false
            referencedRelation: "sizes"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          bogo_enabled: boolean
          bogo_ends_at: string | null
          bogo_free_product_id: string | null
          brand_id: string | null
          compare_price: number | null
          cost_price: number | null
          created_at: string
          description_en: string | null
          free_delivery: boolean
          id: string
          is_active: boolean
          is_featured: boolean
          name_en: string
          price: number
          sku: string | null
          slug: string
          updated_at: string
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          bogo_enabled?: boolean
          bogo_ends_at?: string | null
          bogo_free_product_id?: string | null
          brand_id?: string | null
          compare_price?: number | null
          cost_price?: number | null
          created_at?: string
          description_en?: string | null
          free_delivery?: boolean
          id?: string
          is_active?: boolean
          is_featured?: boolean
          name_en: string
          price?: number
          sku?: string | null
          slug: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          bogo_enabled?: boolean
          bogo_ends_at?: string | null
          bogo_free_product_id?: string | null
          brand_id?: string | null
          compare_price?: number | null
          cost_price?: number | null
          created_at?: string
          description_en?: string | null
          free_delivery?: boolean
          id?: string
          is_active?: boolean
          is_featured?: boolean
          name_en?: string
          price?: number
          sku?: string | null
          slug?: string
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_bogo_free_product_id_fkey"
            columns: ["bogo_free_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_notification_entries: {
        Row: {
          created_at: string
          display_name: string
          id: string
          is_active: boolean
          location: string | null
          product_id: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          id?: string
          is_active?: boolean
          location?: string | null
          product_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          is_active?: boolean
          location?: string | null
          product_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_notification_entries_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_notification_settings: {
        Row: {
          display_seconds: number
          enabled: boolean
          id: boolean
          initial_delay_seconds: number
          interval_seconds: number
          max_per_session: number
          mode: string
          page_targets: string[]
          position: string
          real_lookback_days: number
          real_statuses: string[]
          show_location: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          display_seconds?: number
          enabled?: boolean
          id?: boolean
          initial_delay_seconds?: number
          interval_seconds?: number
          max_per_session?: number
          mode?: string
          page_targets?: string[]
          position?: string
          real_lookback_days?: number
          real_statuses?: string[]
          show_location?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          display_seconds?: number
          enabled?: boolean
          id?: boolean
          initial_delay_seconds?: number
          interval_seconds?: number
          max_per_session?: number
          mode?: string
          page_targets?: string[]
          position?: string
          real_lookback_days?: number
          real_statuses?: string[]
          show_location?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reseller_email_otps: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          new_email: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          new_email: string
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          new_email?: string
          user_id?: string
        }
        Relationships: []
      }
      reseller_notices: {
        Row: {
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          is_active: boolean
          message: string
          priority: string
          starts_at: string
          target_reseller_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          message: string
          priority?: string
          starts_at?: string
          target_reseller_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          message?: string
          priority?: string
          starts_at?: string
          target_reseller_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reseller_notices_target_reseller_id_fkey"
            columns: ["target_reseller_id"]
            isOneToOne: false
            referencedRelation: "resellers"
            referencedColumns: ["id"]
          },
        ]
      }
      reseller_payout_accounts: {
        Row: {
          account_name: string | null
          account_number: string
          allow_edit: boolean
          bank_name: string | null
          branch_name: string | null
          created_at: string
          id: string
          method: string
          reseller_id: string
          routing_number: string | null
          updated_at: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          account_name?: string | null
          account_number: string
          allow_edit?: boolean
          bank_name?: string | null
          branch_name?: string | null
          created_at?: string
          id?: string
          method: string
          reseller_id: string
          routing_number?: string | null
          updated_at?: string
          verified_at?: string
        }
        Update: {
          account_name?: string | null
          account_number?: string
          allow_edit?: boolean
          bank_name?: string | null
          branch_name?: string | null
          created_at?: string
          id?: string
          method?: string
          reseller_id?: string
          routing_number?: string | null
          updated_at?: string
          verified_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reseller_payout_accounts_reseller_id_fkey"
            columns: ["reseller_id"]
            isOneToOne: false
            referencedRelation: "resellers"
            referencedColumns: ["id"]
          },
        ]
      }
      reseller_payout_otps: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          payload: NonNullable<Json>
          sent_to: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          payload: NonNullable<Json>
          sent_to: string
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          payload?: NonNullable<Json>
          sent_to?: string
          user_id?: string
        }
        Relationships: []
      }
      reseller_phone_otps: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          phone: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          phone: string
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          phone?: string
          user_id?: string
        }
        Relationships: []
      }
      reseller_settings: {
        Row: {
          created_at: string
          id: string
          min_withdraw_amount: number
          notice: string | null
          packaging_cost: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          min_withdraw_amount?: number
          notice?: string | null
          packaging_cost?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          min_withdraw_amount?: number
          notice?: string | null
          packaging_cost?: number
          updated_at?: string
        }
        Relationships: []
      }
      reseller_tutorials: {
        Row: {
          created_at: string
          created_by: string
          id: string
          is_published: boolean
          sort_order: number
          title: string
          updated_at: string
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
          is_published?: boolean
          sort_order?: number
          title: string
          updated_at?: string
          youtube_video_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          is_published?: boolean
          sort_order?: number
          title?: string
          updated_at?: string
          youtube_video_id?: string
        }
        Relationships: []
      }
      reseller_withdrawals: {
        Row: {
          account_name: string | null
          account_number: string
          admin_note: string | null
          amount: number
          created_at: string
          id: string
          method: string
          note: string | null
          processed_at: string | null
          processed_by: string | null
          reseller_id: string
          status: string
          transaction_ref: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_name?: string | null
          account_number: string
          admin_note?: string | null
          amount: number
          created_at?: string
          id?: string
          method: string
          note?: string | null
          processed_at?: string | null
          processed_by?: string | null
          reseller_id: string
          status?: string
          transaction_ref?: string | null
          updated_at?: string
        }
        Update: {
          account_name?: string | null
          account_number?: string
          admin_note?: string | null
          amount?: number
          created_at?: string
          id?: string
          method?: string
          note?: string | null
          processed_at?: string | null
          processed_by?: string | null
          reseller_id?: string
          status?: string
          transaction_ref?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reseller_withdrawals_reseller_id_fkey"
            columns: ["reseller_id"]
            isOneToOne: false
            referencedRelation: "resellers"
            referencedColumns: ["id"]
          },
        ]
      }
      resellers: {
        Row: {
          address: string | null
          admin_note: string | null
          approved_at: string | null
          avatar_url: string | null
          business_name: string
          created_at: string
          email: string | null
          email_verified_at: string | null
          full_name: string
          id: string
          nid_number: string | null
          page_url: string | null
          pending_balance: number
          phone: string
          phone_verified_at: string | null
          status: string
          total_withdrawn: number
          updated_at: string
          user_id: string
          wallet_balance: number
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          admin_note?: string | null
          approved_at?: string | null
          avatar_url?: string | null
          business_name: string
          created_at?: string
          email?: string | null
          email_verified_at?: string | null
          full_name: string
          id?: string
          nid_number?: string | null
          page_url?: string | null
          pending_balance?: number
          phone: string
          phone_verified_at?: string | null
          status?: string
          total_withdrawn?: number
          updated_at?: string
          user_id: string
          wallet_balance?: number
        }
        Update: {
          address?: string | null
          admin_note?: string | null
          approved_at?: string | null
          avatar_url?: string | null
          business_name?: string
          created_at?: string
          email?: string | null
          email_verified_at?: string | null
          full_name?: string
          id?: string
          nid_number?: string | null
          page_url?: string | null
          pending_balance?: number
          phone?: string
          phone_verified_at?: string | null
          status?: string
          total_withdrawn?: number
          updated_at?: string
          user_id?: string
          wallet_balance?: number
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          created_at: string
          id: string
          permission_key: string
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          permission_key: string
          role: string
        }
        Update: {
          created_at?: string
          id?: string
          permission_key?: string
          role?: string
        }
        Relationships: []
      }
      site_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: string
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      sizes: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      sms_logs: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message: string
          order_id: string | null
          order_number: string | null
          phone: string
          phone_number: string | null
          provider: string | null
          provider_response: Json | null
          response: Json | null
          sent_at: string | null
          status: string
          template: string | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message: string
          order_id?: string | null
          order_number?: string | null
          phone: string
          phone_number?: string | null
          provider?: string | null
          provider_response?: Json | null
          response?: Json | null
          sent_at?: string | null
          status?: string
          template?: string | null
          type?: string | null
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message?: string
          order_id?: string | null
          order_number?: string | null
          phone?: string
          phone_number?: string | null
          provider?: string | null
          provider_response?: Json | null
          response?: Json | null
          sent_at?: string | null
          status?: string
          template?: string | null
          type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sms_logs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      static_pages: {
        Row: {
          content_en: string | null
          created_at: string
          id: string
          is_published: boolean
          slug: string
          title_en: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_en?: string | null
          created_at?: string
          id?: string
          is_published?: boolean
          slug: string
          title_en: string
          updated_at?: string
        }
        Update: {
          content_en?: string | null
          created_at?: string
          id?: string
          is_published?: boolean
          slug?: string
          title_en?: string
          updated_at?: string
        }
        Relationships: []
      }
      stock_adjustments: {
        Row: {
          adjusted_by: string | null
          adjustment: number | null
          created_at: string
          id: string
          new_stock: number | null
          notes: string | null
          previous_stock: number | null
          product_id: string | null
          product_size_id: string | null
          reason: string | null
          size: string | null
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          adjusted_by?: string | null
          adjustment?: number | null
          created_at?: string
          id?: string
          new_stock?: number | null
          notes?: string | null
          previous_stock?: number | null
          product_id?: string | null
          product_size_id?: string | null
          reason?: string | null
          size?: string | null
          variant_id?: string | null
        }
        Update: {
          adjusted_by?: string | null
          adjustment?: number | null
          created_at?: string
          id?: string
          new_stock?: number | null
          notes?: string | null
          previous_stock?: number | null
          product_id?: string | null
          product_size_id?: string | null
          reason?: string | null
          size?: string | null
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_adjustments_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustments_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      team_profiles: {
        Row: {
          address: string | null
          avatar_url: string | null
          created_at: string
          designation: string | null
          display_name: string | null
          emergency_contact: string | null
          id: string
          is_active: boolean | null
          notes: string | null
          phone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          avatar_url?: string | null
          created_at?: string
          designation?: string | null
          display_name?: string | null
          emergency_contact?: string | null
          id?: string
          is_active?: boolean | null
          notes?: string | null
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string | null
          avatar_url?: string | null
          created_at?: string
          designation?: string | null
          display_name?: string | null
          emergency_contact?: string | null
          id?: string
          is_active?: boolean | null
          notes?: string | null
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      theme_settings: {
        Row: {
          accent_color: string | null
          border_radius: string | null
          created_at: string
          custom_css: string | null
          dark_mode: boolean | null
          font_family: string | null
          id: string
          primary_color: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string | null
          border_radius?: string | null
          created_at?: string
          custom_css?: string | null
          dark_mode?: boolean | null
          font_family?: string | null
          id?: string
          primary_color?: string | null
          updated_at?: string
        }
        Update: {
          accent_color?: string | null
          border_radius?: string | null
          created_at?: string
          custom_css?: string | null
          dark_mode?: boolean | null
          font_family?: string | null
          id?: string
          primary_color?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      user_permissions: {
        Row: {
          created_at: string
          id: string
          override_type: string | null
          permission: string
          permission_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          override_type?: string | null
          permission: string
          permission_key: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          override_type?: string | null
          permission?: string
          permission_key?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      webhook_logs: {
        Row: {
          consignment_id: string | null
          courier_code: string | null
          created_at: string
          error_message: string | null
          event: string | null
          id: string
          ip_address: string | null
          is_processed: boolean | null
          order_id: string | null
          order_number: string | null
          payload: Json | null
          processed_at: string | null
          processing_notes: string | null
          processing_result: string | null
          raw_payload: Json | null
          request_headers: Json | null
          response_sent: Json | null
          retry_count: number | null
          source: string
          status: string
          status_mapped: string | null
          status_received: string | null
          tracking_code: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          consignment_id?: string | null
          courier_code?: string | null
          created_at?: string
          error_message?: string | null
          event?: string | null
          id?: string
          ip_address?: string | null
          is_processed?: boolean | null
          order_id?: string | null
          order_number?: string | null
          payload?: Json | null
          processed_at?: string | null
          processing_notes?: string | null
          processing_result?: string | null
          raw_payload?: Json | null
          request_headers?: Json | null
          response_sent?: Json | null
          retry_count?: number | null
          source: string
          status?: string
          status_mapped?: string | null
          status_received?: string | null
          tracking_code?: string | null
          updated_at?: string | null
        }
        Update: {
          consignment_id?: string | null
          courier_code?: string | null
          created_at?: string
          error_message?: string | null
          event?: string | null
          id?: string
          ip_address?: string | null
          is_processed?: boolean | null
          order_id?: string | null
          order_number?: string | null
          payload?: Json | null
          processed_at?: string | null
          processing_notes?: string | null
          processing_result?: string | null
          raw_payload?: Json | null
          request_headers?: Json | null
          response_sent?: Json | null
          retry_count?: number | null
          source?: string
          status?: string
          status_mapped?: string | null
          status_received?: string | null
          tracking_code?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "webhook_logs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_order_courier_note: {
        Args: {
          _courier_status: string
          _follow_up_at?: string
          _note: string
          _order_id: string
          _reason: string
          _requires_follow_up: boolean
          _source: string
        }
        Returns: string
      }
      admin_orders_list: {
        Args: {
          _advance?: string
          _bucket?: string
          _courier_id?: string
          _from?: string
          _search?: string
          _status?: string
          _to?: string
          _zone?: string
        }
        Returns: {
          admin_notes: string | null
          advance_payment_amount: number | null
          advance_payment_status: string
          advance_payment_zone: string | null
          consignment_id: string | null
          courier_charge_source: string | null
          courier_delivery_charge: number | null
          courier_id: string | null
          courier_last_sync_at: string | null
          courier_return_charge: number | null
          courier_status: string | null
          courier_status_at: string | null
          courier_status_raw: string | null
          created_at: string
          customer_address: string
          customer_id: string
          customer_name: string
          customer_phone: string
          deleted_at: string | null
          device_id: string | null
          discount_amount: number | null
          discount_note: string | null
          fulfillment_status: string
          has_open_exception: boolean
          held_at: string | null
          held_by_name: string | null
          hold_reason: string | null
          id: string
          invoice_share_token: string | null
          ip_address: string | null
          is_deleted: boolean
          is_flagged: boolean
          is_on_hold: boolean
          label_created_at: string | null
          last_activity_at: string | null
          notes: string | null
          order_number: string
          payment_status: string
          payment_transaction_id: string | null
          picked_up_at: string | null
          pickup_requested_at: string | null
          pickup_source: string | null
          pickup_status: string
          ready_to_ship_at: string | null
          requires_advance_payment: boolean
          reseller_base_amount: number | null
          reseller_id: string | null
          reseller_packaging_cost: number | null
          reseller_profit: number | null
          reseller_profit_state: string
          reseller_sale_amount: number | null
          return_status: string
          risk_score: number
          shipping_cost: number
          shipping_zone: string
          status: string
          subtotal: number
          total: number
          tracking_code: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_orders_page: {
        Args: {
          _advance?: string
          _bucket?: string
          _courier_id?: string
          _from?: string
          _limit?: number
          _offset?: number
          _search?: string
          _status?: string
          _to?: string
          _zone?: string
        }
        Returns: Json
      }
      apply_courier_event: {
        Args: {
          _dedupe_key: string
          _event_at: string
          _message: string
          _normalized: string
          _order_id: string
          _payload: Json
          _provider: string
          _raw_status: string
          _source: string
        }
        Returns: boolean
      }
      apply_return_disposition: { Args: { _return_id: string }; Returns: Json }
      cancel_pickup_batch: {
        Args: { _batch_id: string; _reason: string }
        Returns: undefined
      }
      courier_outcomes_report: {
        Args: { _courier_id?: string; _from: string; _to: string }
        Returns: Json
      }
      courier_report_flags: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      create_pickup_batch: {
        Args: {
          _courier_id: string
          _notes: string
          _order_ids: string[]
          _pickup_date: string
          _rider_name: string
          _rider_phone: string
        }
        Returns: string
      }
      current_actor_name: { Args: Record<PropertyKey, never>; Returns: string }
      current_reseller_id: { Args: Record<PropertyKey, never>; Returns: string }
      ensure_order_return: {
        Args: { _order_id: string; _reason: string; _source: string }
        Returns: string
      }
      get_purchase_notifications: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      has_permission: {
        Args: { _key: string; _user_id: string }
        Returns: boolean
      }
      inspect_return_item: {
        Args: { _data: Json; _item_id: string }
        Returns: undefined
      }
      is_approved_reseller: { Args: { _user_id: string }; Returns: boolean }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
      log_order_event: {
        Args: {
          _field: string
          _from: string
          _metadata?: Json
          _note: string
          _order_id: string
          _reason: string
          _to: string
          _type: string
        }
        Returns: undefined
      }
      logistics_report: { Args: { _from: string; _to: string }; Returns: Json }
      order_fulfillment_action: {
        Args: {
          _action: string
          _data?: Json
          _note?: string
          _order_id: string
        }
        Returns: undefined
      }
      order_has_pickup_evidence: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      order_in_bucket: {
        Args: {
          _bucket: string
          o: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      order_lifecycle_counts: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      order_status_transition_allowed: {
        Args: { _from: string; _system?: boolean; _to: string }
        Returns: boolean
      }
      pickup_reconciliation: { Args: Record<PropertyKey, never>; Returns: Json }
      pn_district: {
        Args: { _address: string; _zone: string }
        Returns: string
      }
      process_reseller_withdrawal: {
        Args: {
          _action: string
          _admin_note: string
          _id: string
          _transaction_ref: string
        }
        Returns: undefined
      }
      receive_order_return: {
        Args: { _note: string; _order_id: string; _packaging_condition: string }
        Returns: string
      }
      receive_selected_order_return: {
        Args: {
          _items: Json
          _note: string
          _order_id: string
          _packaging_condition: string
        }
        Returns: string
      }
      record_courier_event: {
        Args: {
          _dedupe_key: string
          _event_at: string
          _message?: string
          _normalized: string
          _order_id: string
          _payload: Json
          _provider: string
          _raw_status: string
          _source: string
        }
        Returns: boolean
      }
      record_manual_courier_status: {
        Args: { _note: string; _order_id: string; _status: string }
        Returns: undefined
      }
      record_order_courier_charges: {
        Args: { _delivery: number; _order_id: string; _return: number }
        Returns: undefined
      }
      record_pickup_handover: {
        Args: {
          _batch_id: string
          _handed_order_ids: string[]
          _rider_name: string
          _rider_phone: string
        }
        Returns: undefined
      }
      refresh_order_exception: {
        Args: { _order_id: string }
        Returns: undefined
      }
      release_pickup_remainder: {
        Args: { _batch_id: string; _reason: string }
        Returns: undefined
      }
      request_reseller_withdrawal: {
        Args: { _account_id: string; _amount: number; _note: string }
        Returns: string
      }
      require_permission: { Args: { _key: string }; Returns: undefined }
      resolve_order_courier_note: {
        Args: { _note_id: string; _resolution: string }
        Returns: undefined
      }
      set_order_hold: {
        Args: { _hold: boolean; _order_id: string; _reason?: string }
        Returns: undefined
      }
      update_order_return: {
        Args: {
          _order_id: string
          _reason: string
          _return_tracking: string
          _status: string
        }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
