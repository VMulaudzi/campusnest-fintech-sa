export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      academic_goal_checkins: {
        Row: {
          assessment: string | null;
          checkin_date: string;
          comment: string | null;
          confidence: string | null;
          created_at: string;
          goal_id: string;
          id: string;
          mark: number | null;
          user_id: string;
        };
        Insert: {
          assessment?: string | null;
          checkin_date?: string;
          comment?: string | null;
          confidence?: string | null;
          created_at?: string;
          goal_id: string;
          id?: string;
          mark?: number | null;
          user_id: string;
        };
        Update: {
          assessment?: string | null;
          checkin_date?: string;
          comment?: string | null;
          confidence?: string | null;
          created_at?: string;
          goal_id?: string;
          id?: string;
          mark?: number | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "academic_goal_checkins_goal_id_fkey";
            columns: ["goal_id"];
            isOneToOne: false;
            referencedRelation: "academic_goals";
            referencedColumns: ["id"];
          },
        ];
      };
      academic_goal_followups: {
        Row: {
          action: string;
          completed: boolean;
          completed_at: string | null;
          created_at: string;
          due_date: string | null;
          goal_id: string;
          id: string;
          owner_note: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          action: string;
          completed?: boolean;
          completed_at?: string | null;
          created_at?: string;
          due_date?: string | null;
          goal_id: string;
          id?: string;
          owner_note?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          action?: string;
          completed?: boolean;
          completed_at?: string | null;
          created_at?: string;
          due_date?: string | null;
          goal_id?: string;
          id?: string;
          owner_note?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "academic_goal_followups_goal_id_fkey";
            columns: ["goal_id"];
            isOneToOne: false;
            referencedRelation: "academic_goals";
            referencedColumns: ["id"];
          },
        ];
      };
      academic_goals: {
        Row: {
          academic_year: number;
          created_at: string;
          credits: number | null;
          current_mark: number | null;
          id: string;
          module_code: string | null;
          notes: string | null;
          priority: string;
          status: string;
          subject: string;
          target_mark: number;
          term: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          academic_year?: number;
          created_at?: string;
          credits?: number | null;
          current_mark?: number | null;
          id?: string;
          module_code?: string | null;
          notes?: string | null;
          priority?: string;
          status?: string;
          subject: string;
          target_mark?: number;
          term?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          academic_year?: number;
          created_at?: string;
          credits?: number | null;
          current_mark?: number | null;
          id?: string;
          module_code?: string | null;
          notes?: string | null;
          priority?: string;
          status?: string;
          subject?: string;
          target_mark?: number;
          term?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      access_audit_log: {
        Row: {
          actor_email: string | null;
          actor_user_id: string | null;
          created_at: string;
          details: Json | null;
          event_type: string;
          id: string;
          module: string | null;
          path: string | null;
          role: string | null;
          target_user_id: string | null;
        };
        Insert: {
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          details?: Json | null;
          event_type: string;
          id?: string;
          module?: string | null;
          path?: string | null;
          role?: string | null;
          target_user_id?: string | null;
        };
        Update: {
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          details?: Json | null;
          event_type?: string;
          id?: string;
          module?: string | null;
          path?: string | null;
          role?: string | null;
          target_user_id?: string | null;
        };
        Relationships: [];
      };
      accommodation_search_requests: {
        Row: {
          campus_name: string | null;
          created_at: string;
          extra_notes: string | null;
          id: string;
          max_distance_km: number | null;
          max_monthly_budget: number | null;
          results: Json;
          room_type: string | null;
          university_name: string | null;
          user_id: string | null;
        };
        Insert: {
          campus_name?: string | null;
          created_at?: string;
          extra_notes?: string | null;
          id?: string;
          max_distance_km?: number | null;
          max_monthly_budget?: number | null;
          results?: Json;
          room_type?: string | null;
          university_name?: string | null;
          user_id?: string | null;
        };
        Update: {
          campus_name?: string | null;
          created_at?: string;
          extra_notes?: string | null;
          id?: string;
          max_distance_km?: number | null;
          max_monthly_budget?: number | null;
          results?: Json;
          room_type?: string | null;
          university_name?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      accommodation_universities: {
        Row: {
          accommodation_id: string;
          created_at: string;
          distance_km: number | null;
          id: string;
          university_id: string;
          updated_at: string;
        };
        Insert: {
          accommodation_id: string;
          created_at?: string;
          distance_km?: number | null;
          id?: string;
          university_id: string;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string;
          created_at?: string;
          distance_km?: number | null;
          id?: string;
          university_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "accommodation_universities_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accommodation_universities_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      accommodations: {
        Row: {
          accreditation_expires_on: string | null;
          accreditation_status: Database["public"]["Enums"]["accreditation_status"];
          address: string | null;
          campus_id: string | null;
          contact_email: string | null;
          contact_phone: string | null;
          created_at: string;
          description: string | null;
          distance_from_campus_km: number | null;
          geocoded_at: string | null;
          has_backup_power: boolean | null;
          has_daily_meals: boolean | null;
          has_fire_safety_cert: boolean | null;
          has_health_safety_cert: boolean | null;
          has_security_24_7: boolean | null;
          has_study_areas: boolean | null;
          has_transport_service: boolean | null;
          has_wifi: boolean | null;
          has_zoning_cert: boolean | null;
          id: string;
          latitude: number | null;
          location_accuracy_m: number | null;
          location_captured_at: string | null;
          location_captured_by: string | null;
          location_device_id: string | null;
          location_source: string | null;
          longitude: number | null;
          name: string;
          notes: string | null;
          nsfas_reg_number: string | null;
          owner_company: string | null;
          owner_university_id: string | null;
          owner_user_id: string | null;
          ownership: string;
          photos: string[];
          security_company_id: string | null;
          security_phone: string | null;
          total_rooms: number | null;
          updated_at: string;
        };
        Insert: {
          accreditation_expires_on?: string | null;
          accreditation_status?: Database["public"]["Enums"]["accreditation_status"];
          address?: string | null;
          campus_id?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          description?: string | null;
          distance_from_campus_km?: number | null;
          geocoded_at?: string | null;
          has_backup_power?: boolean | null;
          has_daily_meals?: boolean | null;
          has_fire_safety_cert?: boolean | null;
          has_health_safety_cert?: boolean | null;
          has_security_24_7?: boolean | null;
          has_study_areas?: boolean | null;
          has_transport_service?: boolean | null;
          has_wifi?: boolean | null;
          has_zoning_cert?: boolean | null;
          id?: string;
          latitude?: number | null;
          location_accuracy_m?: number | null;
          location_captured_at?: string | null;
          location_captured_by?: string | null;
          location_device_id?: string | null;
          location_source?: string | null;
          longitude?: number | null;
          name: string;
          notes?: string | null;
          nsfas_reg_number?: string | null;
          owner_company?: string | null;
          owner_university_id?: string | null;
          owner_user_id?: string | null;
          ownership?: string;
          photos?: string[];
          security_company_id?: string | null;
          security_phone?: string | null;
          total_rooms?: number | null;
          updated_at?: string;
        };
        Update: {
          accreditation_expires_on?: string | null;
          accreditation_status?: Database["public"]["Enums"]["accreditation_status"];
          address?: string | null;
          campus_id?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          description?: string | null;
          distance_from_campus_km?: number | null;
          geocoded_at?: string | null;
          has_backup_power?: boolean | null;
          has_daily_meals?: boolean | null;
          has_fire_safety_cert?: boolean | null;
          has_health_safety_cert?: boolean | null;
          has_security_24_7?: boolean | null;
          has_study_areas?: boolean | null;
          has_transport_service?: boolean | null;
          has_wifi?: boolean | null;
          has_zoning_cert?: boolean | null;
          id?: string;
          latitude?: number | null;
          location_accuracy_m?: number | null;
          location_captured_at?: string | null;
          location_captured_by?: string | null;
          location_device_id?: string | null;
          location_source?: string | null;
          longitude?: number | null;
          name?: string;
          notes?: string | null;
          nsfas_reg_number?: string | null;
          owner_company?: string | null;
          owner_university_id?: string | null;
          owner_user_id?: string | null;
          ownership?: string;
          photos?: string[];
          security_company_id?: string | null;
          security_phone?: string | null;
          total_rooms?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "accommodations_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accommodations_owner_university_id_fkey";
            columns: ["owner_university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accommodations_security_company_id_fkey";
            columns: ["security_company_id"];
            isOneToOne: false;
            referencedRelation: "security_companies";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_applications: {
        Row: {
          accommodation_id: string;
          assessor_name: string | null;
          assessor_user_id: string | null;
          company_address: string | null;
          company_name: string | null;
          contact_email: string | null;
          contact_person: string | null;
          contact_phone: string | null;
          created_at: string;
          created_by: string | null;
          decision_at: string | null;
          decision_reasons: Json | null;
          double_rooms: number;
          fee_per_room: number;
          has_critical_failure: boolean;
          id: string;
          inspection_round: number;
          num_students: number | null;
          paid_at: string | null;
          parent_application_id: string | null;
          pass_status: string | null;
          payment_reference: string | null;
          payment_status: string;
          reference: string | null;
          rejection_reason: string | null;
          reviewer_notes: string | null;
          score_computed_at: string | null;
          scorecard_id: string | null;
          section_scores: Json | null;
          single_rooms: number;
          star_rating: number | null;
          status: Database["public"]["Enums"]["accreditation_app_status"];
          student_count: number | null;
          submitted_at: string | null;
          supervisor_decided_at: string | null;
          supervisor_decision: string | null;
          supervisor_name: string | null;
          supervisor_notes: string | null;
          supervisor_user_id: string | null;
          tax_pin: string | null;
          total_fee: number;
          total_score: number | null;
          updated_at: string;
          valid_from: string | null;
          valid_until: string | null;
        };
        Insert: {
          accommodation_id: string;
          assessor_name?: string | null;
          assessor_user_id?: string | null;
          company_address?: string | null;
          company_name?: string | null;
          contact_email?: string | null;
          contact_person?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          created_by?: string | null;
          decision_at?: string | null;
          decision_reasons?: Json | null;
          double_rooms?: number;
          fee_per_room?: number;
          has_critical_failure?: boolean;
          id?: string;
          inspection_round?: number;
          num_students?: number | null;
          paid_at?: string | null;
          parent_application_id?: string | null;
          pass_status?: string | null;
          payment_reference?: string | null;
          payment_status?: string;
          reference?: string | null;
          rejection_reason?: string | null;
          reviewer_notes?: string | null;
          score_computed_at?: string | null;
          scorecard_id?: string | null;
          section_scores?: Json | null;
          single_rooms?: number;
          star_rating?: number | null;
          status?: Database["public"]["Enums"]["accreditation_app_status"];
          student_count?: number | null;
          submitted_at?: string | null;
          supervisor_decided_at?: string | null;
          supervisor_decision?: string | null;
          supervisor_name?: string | null;
          supervisor_notes?: string | null;
          supervisor_user_id?: string | null;
          tax_pin?: string | null;
          total_fee?: number;
          total_score?: number | null;
          updated_at?: string;
          valid_from?: string | null;
          valid_until?: string | null;
        };
        Update: {
          accommodation_id?: string;
          assessor_name?: string | null;
          assessor_user_id?: string | null;
          company_address?: string | null;
          company_name?: string | null;
          contact_email?: string | null;
          contact_person?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          created_by?: string | null;
          decision_at?: string | null;
          decision_reasons?: Json | null;
          double_rooms?: number;
          fee_per_room?: number;
          has_critical_failure?: boolean;
          id?: string;
          inspection_round?: number;
          num_students?: number | null;
          paid_at?: string | null;
          parent_application_id?: string | null;
          pass_status?: string | null;
          payment_reference?: string | null;
          payment_status?: string;
          reference?: string | null;
          rejection_reason?: string | null;
          reviewer_notes?: string | null;
          score_computed_at?: string | null;
          scorecard_id?: string | null;
          section_scores?: Json | null;
          single_rooms?: number;
          star_rating?: number | null;
          status?: Database["public"]["Enums"]["accreditation_app_status"];
          student_count?: number | null;
          submitted_at?: string | null;
          supervisor_decided_at?: string | null;
          supervisor_decision?: string | null;
          supervisor_name?: string | null;
          supervisor_notes?: string | null;
          supervisor_user_id?: string | null;
          tax_pin?: string | null;
          total_fee?: number;
          total_score?: number | null;
          updated_at?: string;
          valid_from?: string | null;
          valid_until?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_applications_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accreditation_applications_parent_application_id_fkey";
            columns: ["parent_application_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accreditation_applications_scorecard_id_fkey";
            columns: ["scorecard_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_scorecards";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_area_weights: {
        Row: {
          category: string;
          is_gate: boolean;
          label: string | null;
          sort_order: number;
          updated_at: string;
          weight: number;
        };
        Insert: {
          category: string;
          is_gate?: boolean;
          label?: string | null;
          sort_order?: number;
          updated_at?: string;
          weight?: number;
        };
        Update: {
          category?: string;
          is_gate?: boolean;
          label?: string | null;
          sort_order?: number;
          updated_at?: string;
          weight?: number;
        };
        Relationships: [];
      };
      accreditation_audit_log: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_user_id: string | null;
          application_id: string;
          created_at: string;
          entity: string;
          id: string;
          new_value: Json | null;
          old_value: Json | null;
          summary: string | null;
        };
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          application_id: string;
          created_at?: string;
          entity: string;
          id?: string;
          new_value?: Json | null;
          old_value?: Json | null;
          summary?: string | null;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          application_id?: string;
          created_at?: string;
          entity?: string;
          id?: string;
          new_value?: Json | null;
          old_value?: Json | null;
          summary?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_audit_log_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_applications";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_checklist_items: {
        Row: {
          application_id: string;
          created_at: string;
          evidence_note: string | null;
          id: string;
          provided_value: number | null;
          requirement_id: string;
          status: Database["public"]["Enums"]["accreditation_item_status"];
          updated_at: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        Insert: {
          application_id: string;
          created_at?: string;
          evidence_note?: string | null;
          id?: string;
          provided_value?: number | null;
          requirement_id: string;
          status?: Database["public"]["Enums"]["accreditation_item_status"];
          updated_at?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          application_id?: string;
          created_at?: string;
          evidence_note?: string | null;
          id?: string;
          provided_value?: number | null;
          requirement_id?: string;
          status?: Database["public"]["Enums"]["accreditation_item_status"];
          updated_at?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_checklist_items_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accreditation_checklist_items_requirement_id_fkey";
            columns: ["requirement_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_requirements";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_documents: {
        Row: {
          accommodation_id: string | null;
          application_id: string | null;
          created_at: string;
          criterion_id: string | null;
          doc_type: string | null;
          expires_on: string | null;
          file_size_bytes: number | null;
          file_url: string | null;
          id: string;
          mime_type: string | null;
          requirement_id: string | null;
          storage_path: string | null;
          title: string;
          updated_at: string;
          uploaded_by: string | null;
        };
        Insert: {
          accommodation_id?: string | null;
          application_id?: string | null;
          created_at?: string;
          criterion_id?: string | null;
          doc_type?: string | null;
          expires_on?: string | null;
          file_size_bytes?: number | null;
          file_url?: string | null;
          id?: string;
          mime_type?: string | null;
          requirement_id?: string | null;
          storage_path?: string | null;
          title: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          accommodation_id?: string | null;
          application_id?: string | null;
          created_at?: string;
          criterion_id?: string | null;
          doc_type?: string | null;
          expires_on?: string | null;
          file_size_bytes?: number | null;
          file_url?: string | null;
          id?: string;
          mime_type?: string | null;
          requirement_id?: string | null;
          storage_path?: string | null;
          title?: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_documents_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accreditation_documents_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accreditation_documents_criterion_id_fkey";
            columns: ["criterion_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_scorecard_criteria";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accreditation_documents_requirement_id_fkey";
            columns: ["requirement_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_requirements";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_inspections: {
        Row: {
          application_id: string;
          created_at: string;
          findings: string | null;
          follow_up_on: string | null;
          id: string;
          inspector_name: string | null;
          outcome: Database["public"]["Enums"]["inspection_outcome"];
          scheduled_on: string;
          updated_at: string;
        };
        Insert: {
          application_id: string;
          created_at?: string;
          findings?: string | null;
          follow_up_on?: string | null;
          id?: string;
          inspector_name?: string | null;
          outcome?: Database["public"]["Enums"]["inspection_outcome"];
          scheduled_on: string;
          updated_at?: string;
        };
        Update: {
          application_id?: string;
          created_at?: string;
          findings?: string | null;
          follow_up_on?: string | null;
          id?: string;
          inspector_name?: string | null;
          outcome?: Database["public"]["Enums"]["inspection_outcome"];
          scheduled_on?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_inspections_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_applications";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_remediation_items: {
        Row: {
          action_required: string | null;
          completed_at: string | null;
          created_at: string;
          criterion_id: string | null;
          description: string | null;
          evidence_note: string | null;
          id: string;
          is_critical: boolean;
          is_done: boolean;
          max_score: number | null;
          original_score: number | null;
          remediation_id: string;
          requirement_id: string | null;
          sort_order: number;
          title: string;
          updated_at: string;
        };
        Insert: {
          action_required?: string | null;
          completed_at?: string | null;
          created_at?: string;
          criterion_id?: string | null;
          description?: string | null;
          evidence_note?: string | null;
          id?: string;
          is_critical?: boolean;
          is_done?: boolean;
          max_score?: number | null;
          original_score?: number | null;
          remediation_id: string;
          requirement_id?: string | null;
          sort_order?: number;
          title: string;
          updated_at?: string;
        };
        Update: {
          action_required?: string | null;
          completed_at?: string | null;
          created_at?: string;
          criterion_id?: string | null;
          description?: string | null;
          evidence_note?: string | null;
          id?: string;
          is_critical?: boolean;
          is_done?: boolean;
          max_score?: number | null;
          original_score?: number | null;
          remediation_id?: string;
          requirement_id?: string | null;
          sort_order?: number;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_remediation_items_criterion_id_fkey";
            columns: ["criterion_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_scorecard_criteria";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accreditation_remediation_items_remediation_id_fkey";
            columns: ["remediation_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_remediations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accreditation_remediation_items_requirement_id_fkey";
            columns: ["requirement_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_requirements";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_remediations: {
        Row: {
          application_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          reinspection_application_id: string | null;
          resubmission_date: string;
          status: string;
          submitted_at: string | null;
          summary: string | null;
          updated_at: string;
        };
        Insert: {
          application_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          reinspection_application_id?: string | null;
          resubmission_date: string;
          status?: string;
          submitted_at?: string | null;
          summary?: string | null;
          updated_at?: string;
        };
        Update: {
          application_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          reinspection_application_id?: string | null;
          resubmission_date?: string;
          status?: string;
          submitted_at?: string | null;
          summary?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_remediations_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: true;
            referencedRelation: "accreditation_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accreditation_remediations_reinspection_application_id_fkey";
            columns: ["reinspection_application_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_applications";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_requirements: {
        Row: {
          active: boolean;
          answer_type: string;
          category: string;
          code: string;
          created_at: string;
          description: string | null;
          id: string;
          is_mandatory: boolean;
          min_value: number | null;
          ratio_students_per_unit: number | null;
          requires_document: boolean;
          sort_order: number;
          standard_code: string | null;
          title: string;
          unit_label: string | null;
          university_id: string | null;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          answer_type?: string;
          category: string;
          code: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_mandatory?: boolean;
          min_value?: number | null;
          ratio_students_per_unit?: number | null;
          requires_document?: boolean;
          sort_order?: number;
          standard_code?: string | null;
          title: string;
          unit_label?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          answer_type?: string;
          category?: string;
          code?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_mandatory?: boolean;
          min_value?: number | null;
          ratio_students_per_unit?: number | null;
          requires_document?: boolean;
          sort_order?: number;
          standard_code?: string | null;
          title?: string;
          unit_label?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_requirements_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_scorecard_criteria: {
        Row: {
          code: string;
          created_at: string;
          description: string | null;
          id: string;
          is_critical: boolean;
          is_mandatory: boolean;
          max_score: number;
          requires_evidence: boolean;
          section_id: string;
          sort_order: number;
          standard_code: string | null;
          title: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_critical?: boolean;
          is_mandatory?: boolean;
          max_score?: number;
          requires_evidence?: boolean;
          section_id: string;
          sort_order?: number;
          standard_code?: string | null;
          title: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_critical?: boolean;
          is_mandatory?: boolean;
          max_score?: number;
          requires_evidence?: boolean;
          section_id?: string;
          sort_order?: number;
          standard_code?: string | null;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_scorecard_criteria_section_id_fkey";
            columns: ["section_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_scorecard_sections";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_scorecard_sections: {
        Row: {
          code: string;
          created_at: string;
          description: string | null;
          id: string;
          is_mandatory: boolean;
          name: string;
          scorecard_id: string;
          sort_order: number;
          weight: number;
        };
        Insert: {
          code: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_mandatory?: boolean;
          name: string;
          scorecard_id: string;
          sort_order?: number;
          weight?: number;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_mandatory?: boolean;
          name?: string;
          scorecard_id?: string;
          sort_order?: number;
          weight?: number;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_scorecard_sections_scorecard_id_fkey";
            columns: ["scorecard_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_scorecards";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_scorecards: {
        Row: {
          conditional_threshold: number;
          created_at: string;
          description: string | null;
          id: string;
          is_active: boolean;
          name: string;
          pass_threshold: number;
          university_id: string | null;
          updated_at: string;
          version: string;
        };
        Insert: {
          conditional_threshold?: number;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          pass_threshold?: number;
          university_id?: string | null;
          updated_at?: string;
          version?: string;
        };
        Update: {
          conditional_threshold?: number;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          pass_threshold?: number;
          university_id?: string | null;
          updated_at?: string;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_scorecards_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_scores: {
        Row: {
          application_id: string;
          created_at: string;
          criterion_id: string;
          evidence_note: string | null;
          id: string;
          inspector_name: string | null;
          is_not_applicable: boolean;
          score: number | null;
          scored_at: string | null;
          updated_at: string;
        };
        Insert: {
          application_id: string;
          created_at?: string;
          criterion_id: string;
          evidence_note?: string | null;
          id?: string;
          inspector_name?: string | null;
          is_not_applicable?: boolean;
          score?: number | null;
          scored_at?: string | null;
          updated_at?: string;
        };
        Update: {
          application_id?: string;
          created_at?: string;
          criterion_id?: string;
          evidence_note?: string | null;
          id?: string;
          inspector_name?: string | null;
          is_not_applicable?: boolean;
          score?: number | null;
          scored_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_scores_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accreditation_scores_criterion_id_fkey";
            columns: ["criterion_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_scorecard_criteria";
            referencedColumns: ["id"];
          },
        ];
      };
      accreditation_wifi_tests: {
        Row: {
          application_id: string;
          created_at: string;
          download_mbps: number;
          id: string;
          location: string;
          ping_ms: number | null;
          point_no: number;
          recorded_by: string | null;
          tested_at: string;
          updated_at: string;
          upload_mbps: number | null;
        };
        Insert: {
          application_id: string;
          created_at?: string;
          download_mbps: number;
          id?: string;
          location: string;
          ping_ms?: number | null;
          point_no: number;
          recorded_by?: string | null;
          tested_at?: string;
          updated_at?: string;
          upload_mbps?: number | null;
        };
        Update: {
          application_id?: string;
          created_at?: string;
          download_mbps?: number;
          id?: string;
          location?: string;
          ping_ms?: number | null;
          point_no?: number;
          recorded_by?: string | null;
          tested_at?: string;
          updated_at?: string;
          upload_mbps?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "accreditation_wifi_tests_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "accreditation_applications";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_action_log: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_user_id: string | null;
          area: string;
          created_at: string;
          details: Json;
          id: string;
          record_id: string;
          record_label: string | null;
        };
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          area: string;
          created_at?: string;
          details?: Json;
          id?: string;
          record_id: string;
          record_label?: string | null;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          area?: string;
          created_at?: string;
          details?: Json;
          id?: string;
          record_id?: string;
          record_label?: string | null;
        };
        Relationships: [];
      };
      admin_invitation_audit: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_user_id: string | null;
          created_at: string;
          id: string;
          invitation_id: string | null;
          invitee_email: string;
          new_value: Json | null;
          old_value: Json | null;
          roles: Database["public"]["Enums"]["app_role"][];
          summary: string;
        };
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          invitation_id?: string | null;
          invitee_email: string;
          new_value?: Json | null;
          old_value?: Json | null;
          roles?: Database["public"]["Enums"]["app_role"][];
          summary: string;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          invitation_id?: string | null;
          invitee_email?: string;
          new_value?: Json | null;
          old_value?: Json | null;
          roles?: Database["public"]["Enums"]["app_role"][];
          summary?: string;
        };
        Relationships: [
          {
            foreignKeyName: "admin_invitation_audit_invitation_id_fkey";
            columns: ["invitation_id"];
            isOneToOne: false;
            referencedRelation: "admin_invitations";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string | null;
          invited_email: string | null;
          note: string | null;
          preset_key: string | null;
          revoked_at: string | null;
          roles: Database["public"]["Enums"]["app_role"][];
          status: string;
          updated_at: string;
        };
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          invited_email?: string | null;
          note?: string | null;
          preset_key?: string | null;
          revoked_at?: string | null;
          roles?: Database["public"]["Enums"]["app_role"][];
          status?: string;
          updated_at?: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          invited_email?: string | null;
          note?: string | null;
          preset_key?: string | null;
          revoked_at?: string | null;
          roles?: Database["public"]["Enums"]["app_role"][];
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      allocation_conflicts: {
        Row: {
          created_at: string;
          existing_accommodation_id: string | null;
          existing_allocation_id: string | null;
          id: string;
          raised_by: string | null;
          raised_by_email: string | null;
          reason: string;
          requested_accommodation_id: string | null;
          requested_room_id: string | null;
          requires_university_approval: boolean;
          resolution: string | null;
          resolution_notes: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          status: string;
          student_id: string;
          university_approved_at: string | null;
          university_approved_by: string | null;
          university_id: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          existing_accommodation_id?: string | null;
          existing_allocation_id?: string | null;
          id?: string;
          raised_by?: string | null;
          raised_by_email?: string | null;
          reason: string;
          requested_accommodation_id?: string | null;
          requested_room_id?: string | null;
          requires_university_approval?: boolean;
          resolution?: string | null;
          resolution_notes?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          student_id: string;
          university_approved_at?: string | null;
          university_approved_by?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          existing_accommodation_id?: string | null;
          existing_allocation_id?: string | null;
          id?: string;
          raised_by?: string | null;
          raised_by_email?: string | null;
          reason?: string;
          requested_accommodation_id?: string | null;
          requested_room_id?: string | null;
          requires_university_approval?: boolean;
          resolution?: string | null;
          resolution_notes?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          student_id?: string;
          university_approved_at?: string | null;
          university_approved_by?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "allocation_conflicts_existing_accommodation_id_fkey";
            columns: ["existing_accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "allocation_conflicts_existing_allocation_id_fkey";
            columns: ["existing_allocation_id"];
            isOneToOne: false;
            referencedRelation: "allocations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "allocation_conflicts_requested_accommodation_id_fkey";
            columns: ["requested_accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "allocation_conflicts_requested_room_id_fkey";
            columns: ["requested_room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "allocation_conflicts_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "allocation_conflicts_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      allocation_events: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_user_id: string | null;
          allocation_id: string | null;
          application_id: string | null;
          bed_label: string | null;
          created_at: string;
          from_status: string | null;
          id: string;
          lease_end: string | null;
          lease_start: string | null;
          monthly_rate: number | null;
          new_value: Json | null;
          old_value: Json | null;
          room_id: string | null;
          student_id: string | null;
          summary: string | null;
          to_status: string | null;
        };
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          allocation_id?: string | null;
          application_id?: string | null;
          bed_label?: string | null;
          created_at?: string;
          from_status?: string | null;
          id?: string;
          lease_end?: string | null;
          lease_start?: string | null;
          monthly_rate?: number | null;
          new_value?: Json | null;
          old_value?: Json | null;
          room_id?: string | null;
          student_id?: string | null;
          summary?: string | null;
          to_status?: string | null;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          allocation_id?: string | null;
          application_id?: string | null;
          bed_label?: string | null;
          created_at?: string;
          from_status?: string | null;
          id?: string;
          lease_end?: string | null;
          lease_start?: string | null;
          monthly_rate?: number | null;
          new_value?: Json | null;
          old_value?: Json | null;
          room_id?: string | null;
          student_id?: string | null;
          summary?: string | null;
          to_status?: string | null;
        };
        Relationships: [];
      };
      allocations: {
        Row: {
          application_id: string | null;
          bed_label: string | null;
          cancelled_at: string | null;
          created_at: string;
          end_reason: string | null;
          ended_at: string | null;
          id: string;
          lease_end: string;
          lease_start: string;
          monthly_rate: number;
          notes: string | null;
          placed_by_reseller_id: string | null;
          room_id: string;
          status: Database["public"]["Enums"]["allocation_status"];
          student_id: string;
          updated_at: string;
        };
        Insert: {
          application_id?: string | null;
          bed_label?: string | null;
          cancelled_at?: string | null;
          created_at?: string;
          end_reason?: string | null;
          ended_at?: string | null;
          id?: string;
          lease_end: string;
          lease_start: string;
          monthly_rate: number;
          notes?: string | null;
          placed_by_reseller_id?: string | null;
          room_id: string;
          status?: Database["public"]["Enums"]["allocation_status"];
          student_id: string;
          updated_at?: string;
        };
        Update: {
          application_id?: string | null;
          bed_label?: string | null;
          cancelled_at?: string | null;
          created_at?: string;
          end_reason?: string | null;
          ended_at?: string | null;
          id?: string;
          lease_end?: string;
          lease_start?: string;
          monthly_rate?: number;
          notes?: string | null;
          placed_by_reseller_id?: string | null;
          room_id?: string;
          status?: Database["public"]["Enums"]["allocation_status"];
          student_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "allocations_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "allocations_placed_by_reseller_id_fkey";
            columns: ["placed_by_reseller_id"];
            isOneToOne: false;
            referencedRelation: "resellers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "allocations_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "allocations_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      alumni: {
        Row: {
          created_at: string;
          created_by: string | null;
          email: string | null;
          employer_name: string | null;
          employment_status: string;
          faculty: string | null;
          field_of_study: string | null;
          full_name: string;
          graduation_year: number | null;
          id: string;
          industry: string | null;
          invited_at: string | null;
          job_title: string | null;
          joined_at: string | null;
          linkedin_url: string | null;
          mentor_bio: string | null;
          mentor_topics: string[];
          notes: string | null;
          open_to_mentor: boolean;
          phone: string | null;
          qualification: string | null;
          source: string;
          started_role_on: string | null;
          status_updated_at: string | null;
          student_number: string | null;
          university_id: string;
          updated_at: string;
          user_id: string | null;
          verified: boolean;
          work_location: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          employer_name?: string | null;
          employment_status?: string;
          faculty?: string | null;
          field_of_study?: string | null;
          full_name: string;
          graduation_year?: number | null;
          id?: string;
          industry?: string | null;
          invited_at?: string | null;
          job_title?: string | null;
          joined_at?: string | null;
          linkedin_url?: string | null;
          mentor_bio?: string | null;
          mentor_topics?: string[];
          notes?: string | null;
          open_to_mentor?: boolean;
          phone?: string | null;
          qualification?: string | null;
          source?: string;
          started_role_on?: string | null;
          status_updated_at?: string | null;
          student_number?: string | null;
          university_id: string;
          updated_at?: string;
          user_id?: string | null;
          verified?: boolean;
          work_location?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          employer_name?: string | null;
          employment_status?: string;
          faculty?: string | null;
          field_of_study?: string | null;
          full_name?: string;
          graduation_year?: number | null;
          id?: string;
          industry?: string | null;
          invited_at?: string | null;
          job_title?: string | null;
          joined_at?: string | null;
          linkedin_url?: string | null;
          mentor_bio?: string | null;
          mentor_topics?: string[];
          notes?: string | null;
          open_to_mentor?: boolean;
          phone?: string | null;
          qualification?: string | null;
          source?: string;
          started_role_on?: string | null;
          status_updated_at?: string | null;
          student_number?: string | null;
          university_id?: string;
          updated_at?: string;
          user_id?: string | null;
          verified?: boolean;
          work_location?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "alumni_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      alumni_events: {
        Row: {
          body: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          is_published: boolean;
          kind: string;
          link_url: string | null;
          location: string | null;
          published_at: string | null;
          starts_at: string | null;
          title: string;
          university_id: string;
          updated_at: string;
        };
        Insert: {
          body?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_published?: boolean;
          kind?: string;
          link_url?: string | null;
          location?: string | null;
          published_at?: string | null;
          starts_at?: string | null;
          title: string;
          university_id: string;
          updated_at?: string;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_published?: boolean;
          kind?: string;
          link_url?: string | null;
          location?: string | null;
          published_at?: string | null;
          starts_at?: string | null;
          title?: string;
          university_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "alumni_events_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      alumni_mentor_suggestions: {
        Row: {
          alumni_id: string;
          created_at: string;
          id: string;
          note: string | null;
          request_id: string;
          suggested_by: string | null;
          university_id: string;
        };
        Insert: {
          alumni_id: string;
          created_at?: string;
          id?: string;
          note?: string | null;
          request_id: string;
          suggested_by?: string | null;
          university_id: string;
        };
        Update: {
          alumni_id?: string;
          created_at?: string;
          id?: string;
          note?: string | null;
          request_id?: string;
          suggested_by?: string | null;
          university_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "alumni_mentor_suggestions_alumni_id_fkey";
            columns: ["alumni_id"];
            isOneToOne: false;
            referencedRelation: "alumni";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alumni_mentor_suggestions_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "alumni_mentorship_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alumni_mentor_suggestions_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      alumni_mentorship_requests: {
        Row: {
          alumni_id: string;
          created_at: string;
          id: string;
          mentor_contact: string | null;
          mentor_reply: string | null;
          message: string;
          responded_at: string | null;
          status: string;
          student_email: string | null;
          student_name: string | null;
          student_user_id: string;
          topic: string | null;
          updated_at: string;
        };
        Insert: {
          alumni_id: string;
          created_at?: string;
          id?: string;
          mentor_contact?: string | null;
          mentor_reply?: string | null;
          message: string;
          responded_at?: string | null;
          status?: string;
          student_email?: string | null;
          student_name?: string | null;
          student_user_id: string;
          topic?: string | null;
          updated_at?: string;
        };
        Update: {
          alumni_id?: string;
          created_at?: string;
          id?: string;
          mentor_contact?: string | null;
          mentor_reply?: string | null;
          message?: string;
          responded_at?: string | null;
          status?: string;
          student_email?: string | null;
          student_name?: string | null;
          student_user_id?: string;
          topic?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "alumni_mentorship_requests_alumni_id_fkey";
            columns: ["alumni_id"];
            isOneToOne: false;
            referencedRelation: "alumni";
            referencedColumns: ["id"];
          },
        ];
      };
      alumni_message_recipients: {
        Row: {
          alumni_id: string;
          created_at: string;
          message_id: string;
          user_id: string;
        };
        Insert: {
          alumni_id: string;
          created_at?: string;
          message_id: string;
          user_id: string;
        };
        Update: {
          alumni_id?: string;
          created_at?: string;
          message_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "alumni_message_recipients_alumni_id_fkey";
            columns: ["alumni_id"];
            isOneToOne: false;
            referencedRelation: "alumni";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alumni_message_recipients_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "alumni_messages";
            referencedColumns: ["id"];
          },
        ];
      };
      alumni_messages: {
        Row: {
          audience: Json;
          body: string;
          id: string;
          kind: string;
          link_url: string | null;
          notified_count: number;
          sent_at: string;
          sent_by: string | null;
          subject: string;
          university_id: string;
          without_account_count: number;
        };
        Insert: {
          audience?: Json;
          body: string;
          id?: string;
          kind?: string;
          link_url?: string | null;
          notified_count?: number;
          sent_at?: string;
          sent_by?: string | null;
          subject: string;
          university_id: string;
          without_account_count?: number;
        };
        Update: {
          audience?: Json;
          body?: string;
          id?: string;
          kind?: string;
          link_url?: string | null;
          notified_count?: number;
          sent_at?: string;
          sent_by?: string | null;
          subject?: string;
          university_id?: string;
          without_account_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "alumni_messages_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      alumni_partner_links: {
        Row: {
          alumni_id: string;
          created_at: string;
          created_by: string | null;
          ended_on: string | null;
          id: string;
          notes: string | null;
          partner_id: string;
          relationship: string;
          started_on: string | null;
          university_id: string;
          updated_at: string;
        };
        Insert: {
          alumni_id: string;
          created_at?: string;
          created_by?: string | null;
          ended_on?: string | null;
          id?: string;
          notes?: string | null;
          partner_id: string;
          relationship?: string;
          started_on?: string | null;
          university_id: string;
          updated_at?: string;
        };
        Update: {
          alumni_id?: string;
          created_at?: string;
          created_by?: string | null;
          ended_on?: string | null;
          id?: string;
          notes?: string | null;
          partner_id?: string;
          relationship?: string;
          started_on?: string | null;
          university_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "alumni_partner_links_alumni_id_fkey";
            columns: ["alumni_id"];
            isOneToOne: false;
            referencedRelation: "alumni";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alumni_partner_links_partner_id_fkey";
            columns: ["partner_id"];
            isOneToOne: false;
            referencedRelation: "alumni_partners";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alumni_partner_links_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      alumni_partner_members: {
        Row: {
          created_at: string;
          created_by: string | null;
          email: string;
          full_name: string | null;
          id: string;
          partner_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          email: string;
          full_name?: string | null;
          id?: string;
          partner_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          email?: string;
          full_name?: string | null;
          id?: string;
          partner_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "alumni_partner_members_partner_id_fkey";
            columns: ["partner_id"];
            isOneToOne: false;
            referencedRelation: "alumni_partners";
            referencedColumns: ["id"];
          },
        ];
      };
      alumni_partners: {
        Row: {
          contact_email: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          industry: string | null;
          is_active: boolean;
          kind: string;
          name: string;
          notes: string | null;
          university_id: string;
          updated_at: string;
          website: string | null;
        };
        Insert: {
          contact_email?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          industry?: string | null;
          is_active?: boolean;
          kind?: string;
          name: string;
          notes?: string | null;
          university_id: string;
          updated_at?: string;
          website?: string | null;
        };
        Update: {
          contact_email?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          industry?: string | null;
          is_active?: boolean;
          kind?: string;
          name?: string;
          notes?: string | null;
          university_id?: string;
          updated_at?: string;
          website?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "alumni_partners_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      analytics_report_deliveries: {
        Row: {
          bounce_type: string | null;
          created_at: string;
          delivery_status: string | null;
          email: string;
          error: string | null;
          events: Json;
          failure_reason: string | null;
          frequency: string | null;
          full_name: string | null;
          id: string;
          last_event_at: string | null;
          organization: string | null;
          provider_ref: string | null;
          recipient_id: string | null;
          run_id: string;
          sent_at: string | null;
          status: string;
        };
        Insert: {
          bounce_type?: string | null;
          created_at?: string;
          delivery_status?: string | null;
          email: string;
          error?: string | null;
          events?: Json;
          failure_reason?: string | null;
          frequency?: string | null;
          full_name?: string | null;
          id?: string;
          last_event_at?: string | null;
          organization?: string | null;
          provider_ref?: string | null;
          recipient_id?: string | null;
          run_id: string;
          sent_at?: string | null;
          status?: string;
        };
        Update: {
          bounce_type?: string | null;
          created_at?: string;
          delivery_status?: string | null;
          email?: string;
          error?: string | null;
          events?: Json;
          failure_reason?: string | null;
          frequency?: string | null;
          full_name?: string | null;
          id?: string;
          last_event_at?: string | null;
          organization?: string | null;
          provider_ref?: string | null;
          recipient_id?: string | null;
          run_id?: string;
          sent_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "analytics_report_deliveries_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "analytics_report_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      analytics_report_recipients: {
        Row: {
          created_at: string;
          created_by: string | null;
          email: string;
          frequency: string;
          full_name: string;
          id: string;
          is_active: boolean;
          organization: string | null;
          report_key: string;
          role_note: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          email: string;
          frequency?: string;
          full_name: string;
          id?: string;
          is_active?: boolean;
          organization?: string | null;
          report_key?: string;
          role_note?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          email?: string;
          frequency?: string;
          full_name?: string;
          id?: string;
          is_active?: boolean;
          organization?: string | null;
          report_key?: string;
          role_note?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      analytics_report_runs: {
        Row: {
          created_at: string;
          error: string | null;
          failed_count: number;
          finished_at: string | null;
          frequency: string;
          id: string;
          period_label: string | null;
          recipient_count: number;
          report_key: string;
          sent_count: number;
          started_at: string;
          status: string;
          subject: string | null;
          trigger_source: string;
          triggered_by: string | null;
          triggered_by_email: string | null;
        };
        Insert: {
          created_at?: string;
          error?: string | null;
          failed_count?: number;
          finished_at?: string | null;
          frequency?: string;
          id?: string;
          period_label?: string | null;
          recipient_count?: number;
          report_key: string;
          sent_count?: number;
          started_at?: string;
          status?: string;
          subject?: string | null;
          trigger_source?: string;
          triggered_by?: string | null;
          triggered_by_email?: string | null;
        };
        Update: {
          created_at?: string;
          error?: string | null;
          failed_count?: number;
          finished_at?: string | null;
          frequency?: string;
          id?: string;
          period_label?: string | null;
          recipient_count?: number;
          report_key?: string;
          sent_count?: number;
          started_at?: string;
          status?: string;
          subject?: string | null;
          trigger_source?: string;
          triggered_by?: string | null;
          triggered_by_email?: string | null;
        };
        Relationships: [];
      };
      application_documents: {
        Row: {
          application_id: string;
          created_at: string;
          doc_type: string;
          file_size_bytes: number | null;
          id: string;
          mime_type: string | null;
          storage_path: string;
          title: string;
          updated_at: string;
          uploaded_by: string | null;
        };
        Insert: {
          application_id: string;
          created_at?: string;
          doc_type: string;
          file_size_bytes?: number | null;
          id?: string;
          mime_type?: string | null;
          storage_path: string;
          title: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          application_id?: string;
          created_at?: string;
          doc_type?: string;
          file_size_bytes?: number | null;
          id?: string;
          mime_type?: string | null;
          storage_path?: string;
          title?: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "application_documents_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["id"];
          },
        ];
      };
      application_events: {
        Row: {
          actor_email: string | null;
          actor_user_id: string | null;
          application_id: string;
          created_at: string;
          from_status: Database["public"]["Enums"]["application_status"] | null;
          id: string;
          note: string | null;
          reason_code: string | null;
          reason_detail: string | null;
          to_status: Database["public"]["Enums"]["application_status"] | null;
        };
        Insert: {
          actor_email?: string | null;
          actor_user_id?: string | null;
          application_id: string;
          created_at?: string;
          from_status?: Database["public"]["Enums"]["application_status"] | null;
          id?: string;
          note?: string | null;
          reason_code?: string | null;
          reason_detail?: string | null;
          to_status?: Database["public"]["Enums"]["application_status"] | null;
        };
        Update: {
          actor_email?: string | null;
          actor_user_id?: string | null;
          application_id?: string;
          created_at?: string;
          from_status?: Database["public"]["Enums"]["application_status"] | null;
          id?: string;
          note?: string | null;
          reason_code?: string | null;
          reason_detail?: string | null;
          to_status?: Database["public"]["Enums"]["application_status"] | null;
        };
        Relationships: [
          {
            foreignKeyName: "application_events_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["id"];
          },
        ];
      };
      applications: {
        Row: {
          academic_year: number;
          accommodation_id: string | null;
          ai_verification: Json | null;
          ai_verification_status: string | null;
          ai_verified_at: string | null;
          allocated_at: string | null;
          applicant_full_name: string | null;
          applicant_id_number: string | null;
          applicant_id_type: string | null;
          approved_at: string | null;
          course_of_study: string | null;
          created_at: string;
          expected_completion_year: number | null;
          funder_liability_accepted: boolean;
          funder_liability_signed_at: string | null;
          funder_liability_signed_name: string | null;
          funder_name: string | null;
          funding_amount: number | null;
          funding_categories: Json;
          funding_contact_email: string | null;
          funding_contact_person: string | null;
          funding_contact_phone: string | null;
          funding_reference: string | null;
          funding_source: string;
          funding_type: string | null;
          id: string;
          next_of_kin_email: string | null;
          next_of_kin_name: string | null;
          next_of_kin_phone: string | null;
          next_of_kin_relationship: string | null;
          notes: string | null;
          passport_country: string | null;
          passport_expiry: string | null;
          payer_email: string | null;
          payer_employer: string | null;
          payer_id_number: string | null;
          payer_name: string | null;
          payer_phone: string | null;
          payer_relationship: string | null;
          preferred_accommodation_id: string | null;
          preferred_campus_id: string | null;
          preferred_room_type: Database["public"]["Enums"]["room_type"] | null;
          priority_score: number;
          reason_code: string | null;
          reason_detail: string | null;
          rejected_at: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          screening_notes: string | null;
          status: Database["public"]["Enums"]["application_status"];
          student_id: string;
          submitted_at: string;
          under_review_at: string | null;
          updated_at: string;
          waitlisted_at: string | null;
          withdrawn_at: string | null;
          year_of_study: number | null;
        };
        Insert: {
          academic_year: number;
          accommodation_id?: string | null;
          ai_verification?: Json | null;
          ai_verification_status?: string | null;
          ai_verified_at?: string | null;
          allocated_at?: string | null;
          applicant_full_name?: string | null;
          applicant_id_number?: string | null;
          applicant_id_type?: string | null;
          approved_at?: string | null;
          course_of_study?: string | null;
          created_at?: string;
          expected_completion_year?: number | null;
          funder_liability_accepted?: boolean;
          funder_liability_signed_at?: string | null;
          funder_liability_signed_name?: string | null;
          funder_name?: string | null;
          funding_amount?: number | null;
          funding_categories?: Json;
          funding_contact_email?: string | null;
          funding_contact_person?: string | null;
          funding_contact_phone?: string | null;
          funding_reference?: string | null;
          funding_source?: string;
          funding_type?: string | null;
          id?: string;
          next_of_kin_email?: string | null;
          next_of_kin_name?: string | null;
          next_of_kin_phone?: string | null;
          next_of_kin_relationship?: string | null;
          notes?: string | null;
          passport_country?: string | null;
          passport_expiry?: string | null;
          payer_email?: string | null;
          payer_employer?: string | null;
          payer_id_number?: string | null;
          payer_name?: string | null;
          payer_phone?: string | null;
          payer_relationship?: string | null;
          preferred_accommodation_id?: string | null;
          preferred_campus_id?: string | null;
          preferred_room_type?: Database["public"]["Enums"]["room_type"] | null;
          priority_score?: number;
          reason_code?: string | null;
          reason_detail?: string | null;
          rejected_at?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          screening_notes?: string | null;
          status?: Database["public"]["Enums"]["application_status"];
          student_id: string;
          submitted_at?: string;
          under_review_at?: string | null;
          updated_at?: string;
          waitlisted_at?: string | null;
          withdrawn_at?: string | null;
          year_of_study?: number | null;
        };
        Update: {
          academic_year?: number;
          accommodation_id?: string | null;
          ai_verification?: Json | null;
          ai_verification_status?: string | null;
          ai_verified_at?: string | null;
          allocated_at?: string | null;
          applicant_full_name?: string | null;
          applicant_id_number?: string | null;
          applicant_id_type?: string | null;
          approved_at?: string | null;
          course_of_study?: string | null;
          created_at?: string;
          expected_completion_year?: number | null;
          funder_liability_accepted?: boolean;
          funder_liability_signed_at?: string | null;
          funder_liability_signed_name?: string | null;
          funder_name?: string | null;
          funding_amount?: number | null;
          funding_categories?: Json;
          funding_contact_email?: string | null;
          funding_contact_person?: string | null;
          funding_contact_phone?: string | null;
          funding_reference?: string | null;
          funding_source?: string;
          funding_type?: string | null;
          id?: string;
          next_of_kin_email?: string | null;
          next_of_kin_name?: string | null;
          next_of_kin_phone?: string | null;
          next_of_kin_relationship?: string | null;
          notes?: string | null;
          passport_country?: string | null;
          passport_expiry?: string | null;
          payer_email?: string | null;
          payer_employer?: string | null;
          payer_id_number?: string | null;
          payer_name?: string | null;
          payer_phone?: string | null;
          payer_relationship?: string | null;
          preferred_accommodation_id?: string | null;
          preferred_campus_id?: string | null;
          preferred_room_type?: Database["public"]["Enums"]["room_type"] | null;
          priority_score?: number;
          reason_code?: string | null;
          reason_detail?: string | null;
          rejected_at?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          screening_notes?: string | null;
          status?: Database["public"]["Enums"]["application_status"];
          student_id?: string;
          submitted_at?: string;
          under_review_at?: string | null;
          updated_at?: string;
          waitlisted_at?: string | null;
          withdrawn_at?: string | null;
          year_of_study?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "applications_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "applications_preferred_accommodation_id_fkey";
            columns: ["preferred_accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "applications_preferred_campus_id_fkey";
            columns: ["preferred_campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "applications_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      apply_funnel_events: {
        Row: {
          created_at: string;
          event_type: string;
          id: string;
          path: string | null;
          referrer: string | null;
          session_id: string | null;
          source: string | null;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          event_type: string;
          id?: string;
          path?: string | null;
          referrer?: string | null;
          session_id?: string | null;
          source?: string | null;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          event_type?: string;
          id?: string;
          path?: string | null;
          referrer?: string | null;
          session_id?: string | null;
          source?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      asset_verification_items: {
        Row: {
          asset_name: string;
          bed_label: string | null;
          condition: Database["public"]["Enums"]["asset_condition"];
          id: string;
          photos: Json;
          quantity: number;
          remarks: string | null;
          verification_id: string;
        };
        Insert: {
          asset_name: string;
          bed_label?: string | null;
          condition?: Database["public"]["Enums"]["asset_condition"];
          id?: string;
          photos?: Json;
          quantity?: number;
          remarks?: string | null;
          verification_id: string;
        };
        Update: {
          asset_name?: string;
          bed_label?: string | null;
          condition?: Database["public"]["Enums"]["asset_condition"];
          id?: string;
          photos?: Json;
          quantity?: number;
          remarks?: string | null;
          verification_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "asset_verification_items_verification_id_fkey";
            columns: ["verification_id"];
            isOneToOne: false;
            referencedRelation: "asset_verifications";
            referencedColumns: ["id"];
          },
        ];
      };
      asset_verifications: {
        Row: {
          allocation_id: string;
          bed_label: string | null;
          created_at: string;
          id: string;
          notes: string | null;
          performed_at: string;
          performed_by: string | null;
          verification_type: Database["public"]["Enums"]["verification_type"];
        };
        Insert: {
          allocation_id: string;
          bed_label?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          performed_at?: string;
          performed_by?: string | null;
          verification_type: Database["public"]["Enums"]["verification_type"];
        };
        Update: {
          allocation_id?: string;
          bed_label?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          performed_at?: string;
          performed_by?: string | null;
          verification_type?: Database["public"]["Enums"]["verification_type"];
        };
        Relationships: [
          {
            foreignKeyName: "asset_verifications_allocation_id_fkey";
            columns: ["allocation_id"];
            isOneToOne: false;
            referencedRelation: "allocations";
            referencedColumns: ["id"];
          },
        ];
      };
      building_budgets: {
        Row: {
          accommodation_id: string;
          budget_expense: number;
          budget_income: number;
          created_at: string;
          created_by: string | null;
          id: string;
          notes: string | null;
          period_month: string;
          threshold_pct: number;
          updated_at: string;
        };
        Insert: {
          accommodation_id: string;
          budget_expense?: number;
          budget_income?: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          notes?: string | null;
          period_month: string;
          threshold_pct?: number;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string;
          budget_expense?: number;
          budget_income?: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          notes?: string | null;
          period_month?: string;
          threshold_pct?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "building_budgets_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      building_finance_entries: {
        Row: {
          accommodation_id: string;
          amount: number;
          category: string;
          created_at: string;
          created_by: string | null;
          description: string | null;
          direction: string;
          entry_date: string;
          id: string;
          invoice_file_name: string | null;
          invoice_path: string | null;
          is_recurring: boolean;
          maintenance_request_id: string | null;
          updated_at: string;
        };
        Insert: {
          accommodation_id: string;
          amount?: number;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          direction: string;
          entry_date?: string;
          id?: string;
          invoice_file_name?: string | null;
          invoice_path?: string | null;
          is_recurring?: boolean;
          maintenance_request_id?: string | null;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string;
          amount?: number;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          direction?: string;
          entry_date?: string;
          id?: string;
          invoice_file_name?: string | null;
          invoice_path?: string | null;
          is_recurring?: boolean;
          maintenance_request_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "building_finance_entries_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "building_finance_entries_maintenance_request_id_fkey";
            columns: ["maintenance_request_id"];
            isOneToOne: false;
            referencedRelation: "maintenance_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      bulk_account_runs: {
        Row: {
          actor_email: string | null;
          actor_user_id: string | null;
          created_at: string;
          created_count: number;
          emailed_count: number;
          failed_count: number;
          id: string;
          kind: string;
          linked_count: number;
          reset_count: number;
          reset_existing: boolean;
          rows: Json;
          scope: string;
          send_welcome_email: boolean;
          skipped_count: number;
          total: number;
        };
        Insert: {
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          created_count?: number;
          emailed_count?: number;
          failed_count?: number;
          id?: string;
          kind: string;
          linked_count?: number;
          reset_count?: number;
          reset_existing?: boolean;
          rows?: Json;
          scope?: string;
          send_welcome_email?: boolean;
          skipped_count?: number;
          total?: number;
        };
        Update: {
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          created_count?: number;
          emailed_count?: number;
          failed_count?: number;
          id?: string;
          kind?: string;
          linked_count?: number;
          reset_count?: number;
          reset_existing?: boolean;
          rows?: Json;
          scope?: string;
          send_welcome_email?: boolean;
          skipped_count?: number;
          total?: number;
        };
        Relationships: [];
      };
      bursaries: {
        Row: {
          academic_year: number;
          accommodation_amount: number | null;
          books_amount: number | null;
          created_at: string;
          funder_id: string;
          id: string;
          living_allowance_amount: number | null;
          status: string;
          student_id: string;
          total_amount: number;
          transport_amount: number | null;
          updated_at: string;
        };
        Insert: {
          academic_year: number;
          accommodation_amount?: number | null;
          books_amount?: number | null;
          created_at?: string;
          funder_id: string;
          id?: string;
          living_allowance_amount?: number | null;
          status?: string;
          student_id: string;
          total_amount?: number;
          transport_amount?: number | null;
          updated_at?: string;
        };
        Update: {
          academic_year?: number;
          accommodation_amount?: number | null;
          books_amount?: number | null;
          created_at?: string;
          funder_id?: string;
          id?: string;
          living_allowance_amount?: number | null;
          status?: string;
          student_id?: string;
          total_amount?: number;
          transport_amount?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bursaries_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bursaries_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      bursary_confirmations: {
        Row: {
          academic_year: number;
          application_id: string | null;
          bursary_id: string | null;
          categories: Json;
          confirmed_at: string | null;
          confirmed_by: string | null;
          created_at: string;
          funder_id: string | null;
          id: string;
          notes: string | null;
          period_month: string;
          resident: boolean;
          status: string;
          student_id: string;
          total_amount: number;
          university_id: string | null;
          updated_at: string;
        };
        Insert: {
          academic_year: number;
          application_id?: string | null;
          bursary_id?: string | null;
          categories?: Json;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          created_at?: string;
          funder_id?: string | null;
          id?: string;
          notes?: string | null;
          period_month: string;
          resident?: boolean;
          status?: string;
          student_id: string;
          total_amount?: number;
          university_id?: string | null;
          updated_at?: string;
        };
        Update: {
          academic_year?: number;
          application_id?: string | null;
          bursary_id?: string | null;
          categories?: Json;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          created_at?: string;
          funder_id?: string | null;
          id?: string;
          notes?: string | null;
          period_month?: string;
          resident?: boolean;
          status?: string;
          student_id?: string;
          total_amount?: number;
          university_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bursary_confirmations_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bursary_confirmations_bursary_id_fkey";
            columns: ["bursary_id"];
            isOneToOne: false;
            referencedRelation: "bursaries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bursary_confirmations_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bursary_confirmations_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bursary_confirmations_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      campus_assignment_rules: {
        Row: {
          created_at: string;
          facility_id: string | null;
          id: string;
          item_code: string | null;
          team_id: string;
          trade: string | null;
          university_id: string;
          zone_type: string | null;
        };
        Insert: {
          created_at?: string;
          facility_id?: string | null;
          id?: string;
          item_code?: string | null;
          team_id: string;
          trade?: string | null;
          university_id: string;
          zone_type?: string | null;
        };
        Update: {
          created_at?: string;
          facility_id?: string | null;
          id?: string;
          item_code?: string | null;
          team_id?: string;
          trade?: string | null;
          university_id?: string;
          zone_type?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "campus_assignment_rules_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "campus_facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "campus_assignment_rules_team_id_fkey";
            columns: ["team_id"];
            isOneToOne: false;
            referencedRelation: "campus_maintenance_teams";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "campus_assignment_rules_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      campus_facilities: {
        Row: {
          created_at: string;
          created_by: string | null;
          facility_type: string;
          id: string;
          location_note: string | null;
          name: string;
          university_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          facility_type?: string;
          id?: string;
          location_note?: string | null;
          name: string;
          university_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          facility_type?: string;
          id?: string;
          location_note?: string | null;
          name?: string;
          university_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "campus_facilities_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      campus_inspection_logs: {
        Row: {
          created_at: string;
          done_by: string | null;
          done_on: string;
          id: string;
          issue_id: string | null;
          notes: string | null;
          outcome: string;
          schedule_id: string;
          university_id: string;
        };
        Insert: {
          created_at?: string;
          done_by?: string | null;
          done_on?: string;
          id?: string;
          issue_id?: string | null;
          notes?: string | null;
          outcome?: string;
          schedule_id: string;
          university_id: string;
        };
        Update: {
          created_at?: string;
          done_by?: string | null;
          done_on?: string;
          id?: string;
          issue_id?: string | null;
          notes?: string | null;
          outcome?: string;
          schedule_id?: string;
          university_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "campus_inspection_logs_issue_id_fkey";
            columns: ["issue_id"];
            isOneToOne: false;
            referencedRelation: "campus_maintenance_issues";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "campus_inspection_logs_schedule_id_fkey";
            columns: ["schedule_id"];
            isOneToOne: false;
            referencedRelation: "campus_inspection_schedules";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "campus_inspection_logs_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      campus_inspection_schedules: {
        Row: {
          active: boolean;
          created_at: string;
          equipment: string | null;
          every_days: number;
          facility_id: string | null;
          id: string;
          last_done_at: string | null;
          last_reminded_on: string | null;
          next_due: string;
          task: string;
          team_id: string | null;
          university_id: string;
          zone_type: string;
        };
        Insert: {
          active?: boolean;
          created_at?: string;
          equipment?: string | null;
          every_days: number;
          facility_id?: string | null;
          id?: string;
          last_done_at?: string | null;
          last_reminded_on?: string | null;
          next_due?: string;
          task: string;
          team_id?: string | null;
          university_id: string;
          zone_type: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          equipment?: string | null;
          every_days?: number;
          facility_id?: string | null;
          id?: string;
          last_done_at?: string | null;
          last_reminded_on?: string | null;
          next_due?: string;
          task?: string;
          team_id?: string | null;
          university_id?: string;
          zone_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "campus_inspection_schedules_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "campus_facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "campus_inspection_schedules_team_id_fkey";
            columns: ["team_id"];
            isOneToOne: false;
            referencedRelation: "campus_maintenance_teams";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "campus_inspection_schedules_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      campus_maintenance_issues: {
        Row: {
          assigned_to: string | null;
          closed_by: string | null;
          cost: number | null;
          created_at: string;
          description: string | null;
          facility_id: string | null;
          id: string;
          item_code: string;
          location_detail: string | null;
          priority: string;
          reported_by: string | null;
          resolved_at: string | null;
          responded_at: string | null;
          response_notes: string | null;
          source: string;
          status: string;
          team_id: string | null;
          title: string;
          trade: string | null;
          university_id: string;
          updated_at: string;
          zone_type: string;
        };
        Insert: {
          assigned_to?: string | null;
          closed_by?: string | null;
          cost?: number | null;
          created_at?: string;
          description?: string | null;
          facility_id?: string | null;
          id?: string;
          item_code: string;
          location_detail?: string | null;
          priority?: string;
          reported_by?: string | null;
          resolved_at?: string | null;
          responded_at?: string | null;
          response_notes?: string | null;
          source?: string;
          status?: string;
          team_id?: string | null;
          title: string;
          trade?: string | null;
          university_id: string;
          updated_at?: string;
          zone_type: string;
        };
        Update: {
          assigned_to?: string | null;
          closed_by?: string | null;
          cost?: number | null;
          created_at?: string;
          description?: string | null;
          facility_id?: string | null;
          id?: string;
          item_code?: string;
          location_detail?: string | null;
          priority?: string;
          reported_by?: string | null;
          resolved_at?: string | null;
          responded_at?: string | null;
          response_notes?: string | null;
          source?: string;
          status?: string;
          team_id?: string | null;
          title?: string;
          trade?: string | null;
          university_id?: string;
          updated_at?: string;
          zone_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "campus_maintenance_issues_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "campus_facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "campus_maintenance_issues_team_id_fkey";
            columns: ["team_id"];
            isOneToOne: false;
            referencedRelation: "campus_maintenance_teams";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "campus_maintenance_issues_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      campus_maintenance_teams: {
        Row: {
          active: boolean;
          contact_email: string | null;
          contact_phone: string | null;
          created_at: string;
          id: string;
          member_ids: string[];
          name: string;
          trade: string | null;
          university_id: string;
        };
        Insert: {
          active?: boolean;
          contact_email?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          id?: string;
          member_ids?: string[];
          name: string;
          trade?: string | null;
          university_id: string;
        };
        Update: {
          active?: boolean;
          contact_email?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          id?: string;
          member_ids?: string[];
          name?: string;
          trade?: string | null;
          university_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "campus_maintenance_teams_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      campuses: {
        Row: {
          address: string | null;
          city: string | null;
          created_at: string;
          id: string;
          institution: string;
          name: string;
          province: string | null;
          university_id: string | null;
          updated_at: string;
        };
        Insert: {
          address?: string | null;
          city?: string | null;
          created_at?: string;
          id?: string;
          institution: string;
          name: string;
          province?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          city?: string | null;
          created_at?: string;
          id?: string;
          institution?: string;
          name?: string;
          province?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "campuses_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      cleaning_areas: {
        Row: {
          accommodation_id: string;
          active: boolean;
          area_type: string;
          assigned_cleaner: string | null;
          checklist: string[];
          clean_time: string;
          created_at: string;
          created_by: string | null;
          days: string[];
          id: string;
          name: string;
          updated_at: string;
        };
        Insert: {
          accommodation_id: string;
          active?: boolean;
          area_type?: string;
          assigned_cleaner?: string | null;
          checklist?: string[];
          clean_time?: string;
          created_at?: string;
          created_by?: string | null;
          days?: string[];
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string;
          active?: boolean;
          area_type?: string;
          assigned_cleaner?: string | null;
          checklist?: string[];
          clean_time?: string;
          created_at?: string;
          created_by?: string | null;
          days?: string[];
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cleaning_areas_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      cleaning_feedback: {
        Row: {
          accommodation_id: string;
          area_id: string | null;
          comment: string | null;
          created_at: string;
          id: string;
          kind: string;
          log_id: string | null;
          missed_on: string | null;
          rating: number | null;
          resolved_at: string | null;
          resolved_by: string | null;
          response: string | null;
          status: string;
          student_id: string | null;
          user_id: string;
        };
        Insert: {
          accommodation_id: string;
          area_id?: string | null;
          comment?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          log_id?: string | null;
          missed_on?: string | null;
          rating?: number | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          response?: string | null;
          status?: string;
          student_id?: string | null;
          user_id?: string;
        };
        Update: {
          accommodation_id?: string;
          area_id?: string | null;
          comment?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          log_id?: string | null;
          missed_on?: string | null;
          rating?: number | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          response?: string | null;
          status?: string;
          student_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cleaning_feedback_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cleaning_feedback_area_id_fkey";
            columns: ["area_id"];
            isOneToOne: false;
            referencedRelation: "cleaning_areas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cleaning_feedback_log_id_fkey";
            columns: ["log_id"];
            isOneToOne: false;
            referencedRelation: "cleaning_logs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cleaning_feedback_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      cleaning_logs: {
        Row: {
          accommodation_id: string;
          area_id: string;
          checklist: Json;
          cleaned_by: string | null;
          cleaned_on: string;
          cleaner_name: string | null;
          completed_at: string;
          created_at: string;
          id: string;
          notes: string | null;
          photo_paths: string[];
          tasks_done: number;
          tasks_total: number;
        };
        Insert: {
          accommodation_id: string;
          area_id: string;
          checklist?: Json;
          cleaned_by?: string | null;
          cleaned_on?: string;
          cleaner_name?: string | null;
          completed_at?: string;
          created_at?: string;
          id?: string;
          notes?: string | null;
          photo_paths?: string[];
          tasks_done?: number;
          tasks_total?: number;
        };
        Update: {
          accommodation_id?: string;
          area_id?: string;
          checklist?: Json;
          cleaned_by?: string | null;
          cleaned_on?: string;
          cleaner_name?: string | null;
          completed_at?: string;
          created_at?: string;
          id?: string;
          notes?: string | null;
          photo_paths?: string[];
          tasks_done?: number;
          tasks_total?: number;
        };
        Relationships: [
          {
            foreignKeyName: "cleaning_logs_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cleaning_logs_area_id_fkey";
            columns: ["area_id"];
            isOneToOne: false;
            referencedRelation: "cleaning_areas";
            referencedColumns: ["id"];
          },
        ];
      };
      coach_conversations: {
        Row: {
          created_at: string;
          id: string;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          title?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      coach_error_log: {
        Row: {
          context: Json;
          conversation_id: string | null;
          created_at: string;
          error_code: string | null;
          error_message: string;
          id: string;
          is_permission_error: boolean;
          stage: string;
          user_id: string | null;
        };
        Insert: {
          context?: Json;
          conversation_id?: string | null;
          created_at?: string;
          error_code?: string | null;
          error_message: string;
          id?: string;
          is_permission_error?: boolean;
          stage: string;
          user_id?: string | null;
        };
        Update: {
          context?: Json;
          conversation_id?: string | null;
          created_at?: string;
          error_code?: string | null;
          error_message?: string;
          id?: string;
          is_permission_error?: boolean;
          stage?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      coach_messages: {
        Row: {
          content: string;
          conversation_id: string;
          created_at: string;
          id: string;
          mode: string;
          role: string;
          user_id: string;
        };
        Insert: {
          content: string;
          conversation_id: string;
          created_at?: string;
          id?: string;
          mode?: string;
          role: string;
          user_id: string;
        };
        Update: {
          content?: string;
          conversation_id?: string;
          created_at?: string;
          id?: string;
          mode?: string;
          role?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "coach_messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "coach_conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      contact_requests: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          internal_notes: string | null;
          message: string | null;
          name: string;
          organization: string | null;
          role: string | null;
          status: Database["public"]["Enums"]["enquiry_status"];
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          internal_notes?: string | null;
          message?: string | null;
          name: string;
          organization?: string | null;
          role?: string | null;
          status?: Database["public"]["Enums"]["enquiry_status"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          internal_notes?: string | null;
          message?: string | null;
          name?: string;
          organization?: string | null;
          role?: string | null;
          status?: Database["public"]["Enums"]["enquiry_status"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      contractor_reviews: {
        Row: {
          comment: string | null;
          created_at: string;
          id: string;
          provider_id: string | null;
          rating: number;
          request_id: string;
          reviewer_id: string | null;
          reviewer_label: string | null;
          updated_at: string;
        };
        Insert: {
          comment?: string | null;
          created_at?: string;
          id?: string;
          provider_id?: string | null;
          rating: number;
          request_id: string;
          reviewer_id?: string | null;
          reviewer_label?: string | null;
          updated_at?: string;
        };
        Update: {
          comment?: string | null;
          created_at?: string;
          id?: string;
          provider_id?: string | null;
          rating?: number;
          request_id?: string;
          reviewer_id?: string | null;
          reviewer_label?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contractor_reviews_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "service_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contractor_reviews_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: true;
            referencedRelation: "maintenance_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      data_access_grants: {
        Row: {
          accommodation_id: string;
          active: boolean;
          created_at: string;
          granted_by: string | null;
          grantee_user_id: string;
          id: string;
          note: string | null;
          updated_at: string;
        };
        Insert: {
          accommodation_id: string;
          active?: boolean;
          created_at?: string;
          granted_by?: string | null;
          grantee_user_id: string;
          id?: string;
          note?: string | null;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string;
          active?: boolean;
          created_at?: string;
          granted_by?: string | null;
          grantee_user_id?: string;
          id?: string;
          note?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "data_access_grants_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      disbursement_requests: {
        Row: {
          accommodation_amount: number;
          authorization_signature: string;
          authorize_pay_accommodation_direct: boolean;
          authorize_pay_student_direct: boolean;
          books_amount: number;
          bursary_id: string;
          created_at: string;
          id: string;
          living_allowance_amount: number;
          period_month: string;
          review_notes: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          student_id: string;
          student_notes: string | null;
          transport_amount: number;
          updated_at: string;
        };
        Insert: {
          accommodation_amount?: number;
          authorization_signature: string;
          authorize_pay_accommodation_direct?: boolean;
          authorize_pay_student_direct?: boolean;
          books_amount?: number;
          bursary_id: string;
          created_at?: string;
          id?: string;
          living_allowance_amount?: number;
          period_month: string;
          review_notes?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          student_id: string;
          student_notes?: string | null;
          transport_amount?: number;
          updated_at?: string;
        };
        Update: {
          accommodation_amount?: number;
          authorization_signature?: string;
          authorize_pay_accommodation_direct?: boolean;
          authorize_pay_student_direct?: boolean;
          books_amount?: number;
          bursary_id?: string;
          created_at?: string;
          id?: string;
          living_allowance_amount?: number;
          period_month?: string;
          review_notes?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          student_id?: string;
          student_notes?: string | null;
          transport_amount?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "disbursement_requests_bursary_id_fkey";
            columns: ["bursary_id"];
            isOneToOne: false;
            referencedRelation: "bursaries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "disbursement_requests_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      disbursements: {
        Row: {
          amount: number;
          bursary_id: string;
          category: Database["public"]["Enums"]["disbursement_category"];
          created_at: string;
          id: string;
          notes: string | null;
          paid_at: string | null;
          reference: string | null;
          scheduled_for: string | null;
          status: Database["public"]["Enums"]["disbursement_status"];
          student_id: string;
          updated_at: string;
        };
        Insert: {
          amount: number;
          bursary_id: string;
          category: Database["public"]["Enums"]["disbursement_category"];
          created_at?: string;
          id?: string;
          notes?: string | null;
          paid_at?: string | null;
          reference?: string | null;
          scheduled_for?: string | null;
          status?: Database["public"]["Enums"]["disbursement_status"];
          student_id: string;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          bursary_id?: string;
          category?: Database["public"]["Enums"]["disbursement_category"];
          created_at?: string;
          id?: string;
          notes?: string | null;
          paid_at?: string | null;
          reference?: string | null;
          scheduled_for?: string | null;
          status?: Database["public"]["Enums"]["disbursement_status"];
          student_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "disbursements_bursary_id_fkey";
            columns: ["bursary_id"];
            isOneToOne: false;
            referencedRelation: "bursaries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "disbursements_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      employer_orgs: {
        Row: {
          contact_email: string | null;
          contact_phone: string | null;
          created_at: string;
          id: string;
          is_verified: boolean;
          name: string;
          owner_user_id: string | null;
          sector: string | null;
          updated_at: string;
          website: string | null;
        };
        Insert: {
          contact_email?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          id?: string;
          is_verified?: boolean;
          name: string;
          owner_user_id?: string | null;
          sector?: string | null;
          updated_at?: string;
          website?: string | null;
        };
        Update: {
          contact_email?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          id?: string;
          is_verified?: boolean;
          name?: string;
          owner_user_id?: string | null;
          sector?: string | null;
          updated_at?: string;
          website?: string | null;
        };
        Relationships: [];
      };
      funded_list_entries: {
        Row: {
          academic_year: number;
          amount: number | null;
          created_at: string;
          full_name: string | null;
          funder_id: string | null;
          funder_name: string | null;
          funding_categories: string[];
          funding_status: string;
          id: string;
          id_number: string | null;
          student_number: string;
          university_id: string | null;
          updated_at: string;
          uploaded_by: string | null;
        };
        Insert: {
          academic_year?: number;
          amount?: number | null;
          created_at?: string;
          full_name?: string | null;
          funder_id?: string | null;
          funder_name?: string | null;
          funding_categories?: string[];
          funding_status?: string;
          id?: string;
          id_number?: string | null;
          student_number: string;
          university_id?: string | null;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          academic_year?: number;
          amount?: number | null;
          created_at?: string;
          full_name?: string | null;
          funder_id?: string | null;
          funder_name?: string | null;
          funding_categories?: string[];
          funding_status?: string;
          id?: string;
          id_number?: string | null;
          student_number?: string;
          university_id?: string | null;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "funded_list_entries_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "funded_list_entries_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      funder_allowance_rule_audit: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          detail: Json;
          funder_id: string | null;
          id: string;
          rule_id: string | null;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          detail?: Json;
          funder_id?: string | null;
          id?: string;
          rule_id?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          detail?: Json;
          funder_id?: string | null;
          id?: string;
          rule_id?: string | null;
        };
        Relationships: [];
      };
      funder_allowance_rules: {
        Row: {
          academic_year: number;
          annual_cap: number | null;
          applies_to: string;
          category: string;
          created_at: string;
          created_by: string | null;
          funder_id: string;
          id: string;
          locked: boolean;
          locked_at: string | null;
          locked_by: string | null;
          monthly_amount: number;
          months: number;
          notes: string | null;
          university_id: string | null;
          updated_at: string;
        };
        Insert: {
          academic_year: number;
          annual_cap?: number | null;
          applies_to?: string;
          category: string;
          created_at?: string;
          created_by?: string | null;
          funder_id: string;
          id?: string;
          locked?: boolean;
          locked_at?: string | null;
          locked_by?: string | null;
          monthly_amount?: number;
          months?: number;
          notes?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Update: {
          academic_year?: number;
          annual_cap?: number | null;
          applies_to?: string;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          funder_id?: string;
          id?: string;
          locked?: boolean;
          locked_at?: string | null;
          locked_by?: string | null;
          monthly_amount?: number;
          months?: number;
          notes?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "funder_allowance_rules_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "funder_allowance_rules_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      funders: {
        Row: {
          contact_person: string | null;
          created_at: string;
          email: string | null;
          funder_type: string | null;
          id: string;
          management_fee_percent: number;
          name: string;
          owner_user_id: string | null;
          phone: string | null;
          thrive_notes: string | null;
          thrive_opt_in: boolean;
          thrive_opted_in_at: string | null;
          updated_at: string;
        };
        Insert: {
          contact_person?: string | null;
          created_at?: string;
          email?: string | null;
          funder_type?: string | null;
          id?: string;
          management_fee_percent?: number;
          name: string;
          owner_user_id?: string | null;
          phone?: string | null;
          thrive_notes?: string | null;
          thrive_opt_in?: boolean;
          thrive_opted_in_at?: string | null;
          updated_at?: string;
        };
        Update: {
          contact_person?: string | null;
          created_at?: string;
          email?: string | null;
          funder_type?: string | null;
          id?: string;
          management_fee_percent?: number;
          name?: string;
          owner_user_id?: string | null;
          phone?: string | null;
          thrive_notes?: string | null;
          thrive_opt_in?: boolean;
          thrive_opted_in_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      gap_funding_requests: {
        Row: {
          accommodation_id: string | null;
          created_at: string;
          id: string;
          landlord_rate: number | null;
          monthly_shortfall: number;
          months_needed: number;
          nsfas_award: number | null;
          reason: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          reviewer_notes: string | null;
          status: Database["public"]["Enums"]["gap_funding_status"];
          student_id: string | null;
          total_requested: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          accommodation_id?: string | null;
          created_at?: string;
          id?: string;
          landlord_rate?: number | null;
          monthly_shortfall: number;
          months_needed?: number;
          nsfas_award?: number | null;
          reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewer_notes?: string | null;
          status?: Database["public"]["Enums"]["gap_funding_status"];
          student_id?: string | null;
          total_requested: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          accommodation_id?: string | null;
          created_at?: string;
          id?: string;
          landlord_rate?: number | null;
          monthly_shortfall?: number;
          months_needed?: number;
          nsfas_award?: number | null;
          reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewer_notes?: string | null;
          status?: Database["public"]["Enums"]["gap_funding_status"];
          student_id?: string | null;
          total_requested?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gap_funding_requests_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gap_funding_requests_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      id_document_access_log: {
        Row: {
          accessed_by: string;
          action: string;
          created_at: string;
          document_id: string;
          id: string;
          owner_user_id: string;
          user_agent: string | null;
        };
        Insert: {
          accessed_by: string;
          action?: string;
          created_at?: string;
          document_id: string;
          id?: string;
          owner_user_id: string;
          user_agent?: string | null;
        };
        Update: {
          accessed_by?: string;
          action?: string;
          created_at?: string;
          document_id?: string;
          id?: string;
          owner_user_id?: string;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "id_document_access_log_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "student_id_documents";
            referencedColumns: ["id"];
          },
        ];
      };
      internet_speed_alerts: {
        Row: {
          accommodation_id: string;
          created_at: string;
          id: string;
          interval_minutes: number;
          measured_download_mbps: number;
          resolution_note: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          status: string;
          target_download_mbps: number;
          tests_counted: number;
          updated_at: string;
          window_end: string;
          window_start: string;
        };
        Insert: {
          accommodation_id: string;
          created_at?: string;
          id?: string;
          interval_minutes: number;
          measured_download_mbps: number;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          target_download_mbps: number;
          tests_counted?: number;
          updated_at?: string;
          window_end: string;
          window_start: string;
        };
        Update: {
          accommodation_id?: string;
          created_at?: string;
          id?: string;
          interval_minutes?: number;
          measured_download_mbps?: number;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          target_download_mbps?: number;
          tests_counted?: number;
          updated_at?: string;
          window_end?: string;
          window_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: "internet_speed_alerts_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      internet_speed_targets: {
        Row: {
          accommodation_id: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          interval_minutes: number;
          is_active: boolean;
          min_tests: number;
          notes: string | null;
          target_download_mbps: number;
          updated_at: string;
        };
        Insert: {
          accommodation_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          interval_minutes?: number;
          is_active?: boolean;
          min_tests?: number;
          notes?: string | null;
          target_download_mbps?: number;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          interval_minutes?: number;
          is_active?: boolean;
          min_tests?: number;
          notes?: string | null;
          target_download_mbps?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "internet_speed_targets_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      internet_speed_tests: {
        Row: {
          access_point: string | null;
          accommodation_id: string;
          connection_type: string;
          created_at: string;
          device_label: string | null;
          download_mbps: number;
          id: string;
          jitter_ms: number | null;
          latency_ms: number | null;
          location_note: string | null;
          network_provider: string | null;
          packet_loss_pct: number | null;
          room_id: string | null;
          satisfaction: string | null;
          screenshot_path: string | null;
          source: string;
          student_id: string | null;
          tested_by: string;
          tester_role: string;
          updated_at: string;
          upload_mbps: number | null;
          wifi_ssid: string | null;
        };
        Insert: {
          access_point?: string | null;
          accommodation_id: string;
          connection_type?: string;
          created_at?: string;
          device_label?: string | null;
          download_mbps: number;
          id?: string;
          jitter_ms?: number | null;
          latency_ms?: number | null;
          location_note?: string | null;
          network_provider?: string | null;
          packet_loss_pct?: number | null;
          room_id?: string | null;
          satisfaction?: string | null;
          screenshot_path?: string | null;
          source?: string;
          student_id?: string | null;
          tested_by?: string;
          tester_role?: string;
          updated_at?: string;
          upload_mbps?: number | null;
          wifi_ssid?: string | null;
        };
        Update: {
          access_point?: string | null;
          accommodation_id?: string;
          connection_type?: string;
          created_at?: string;
          device_label?: string | null;
          download_mbps?: number;
          id?: string;
          jitter_ms?: number | null;
          latency_ms?: number | null;
          location_note?: string | null;
          network_provider?: string | null;
          packet_loss_pct?: number | null;
          room_id?: string | null;
          satisfaction?: string | null;
          screenshot_path?: string | null;
          source?: string;
          student_id?: string | null;
          tested_by?: string;
          tester_role?: string;
          updated_at?: string;
          upload_mbps?: number | null;
          wifi_ssid?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "internet_speed_tests_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "internet_speed_tests_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "internet_speed_tests_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      invoice_lines: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          invoice_id: string;
          line_total: number;
          quantity: number;
          sort_order: number;
          unit_amount: number;
        };
        Insert: {
          created_at?: string;
          description: string;
          id?: string;
          invoice_id: string;
          line_total?: number;
          quantity?: number;
          sort_order?: number;
          unit_amount?: number;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          invoice_id?: string;
          line_total?: number;
          quantity?: number;
          sort_order?: number;
          unit_amount?: number;
        };
        Relationships: [
          {
            foreignKeyName: "invoice_lines_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
        ];
      };
      invoices: {
        Row: {
          accommodation_id: string | null;
          allocation_id: string | null;
          amount: number;
          amount_paid: number;
          created_at: string;
          created_by: string | null;
          due_date: string | null;
          id: string;
          issue_date: string;
          notes: string | null;
          period_month: string;
          reference: string | null;
          status: string;
          student_id: string;
          updated_at: string;
        };
        Insert: {
          accommodation_id?: string | null;
          allocation_id?: string | null;
          amount?: number;
          amount_paid?: number;
          created_at?: string;
          created_by?: string | null;
          due_date?: string | null;
          id?: string;
          issue_date?: string;
          notes?: string | null;
          period_month: string;
          reference?: string | null;
          status?: string;
          student_id: string;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string | null;
          allocation_id?: string | null;
          amount?: number;
          amount_paid?: number;
          created_at?: string;
          created_by?: string | null;
          due_date?: string | null;
          id?: string;
          issue_date?: string;
          notes?: string | null;
          period_month?: string;
          reference?: string | null;
          status?: string;
          student_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoices_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_allocation_id_fkey";
            columns: ["allocation_id"];
            isOneToOne: false;
            referencedRelation: "allocations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      lease_acceptances: {
        Row: {
          accepted_at: string;
          created_at: string;
          id: string;
          ip_address: string | null;
          lease_document_id: string;
          signature_name: string;
          student_id: string | null;
          updated_at: string;
          user_agent: string | null;
          user_id: string;
        };
        Insert: {
          accepted_at?: string;
          created_at?: string;
          id?: string;
          ip_address?: string | null;
          lease_document_id: string;
          signature_name: string;
          student_id?: string | null;
          updated_at?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Update: {
          accepted_at?: string;
          created_at?: string;
          id?: string;
          ip_address?: string | null;
          lease_document_id?: string;
          signature_name?: string;
          student_id?: string | null;
          updated_at?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lease_acceptances_lease_document_id_fkey";
            columns: ["lease_document_id"];
            isOneToOne: false;
            referencedRelation: "lease_documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lease_acceptances_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      lease_documents: {
        Row: {
          accommodation_id: string;
          body_markdown: string | null;
          created_at: string;
          created_by: string | null;
          doc_type: string;
          effective_from: string;
          file_name: string | null;
          file_path: string | null;
          id: string;
          is_active: boolean;
          title: string;
          updated_at: string;
          version: string;
        };
        Insert: {
          accommodation_id: string;
          body_markdown?: string | null;
          created_at?: string;
          created_by?: string | null;
          doc_type?: string;
          effective_from?: string;
          file_name?: string | null;
          file_path?: string | null;
          id?: string;
          is_active?: boolean;
          title: string;
          updated_at?: string;
          version?: string;
        };
        Update: {
          accommodation_id?: string;
          body_markdown?: string | null;
          created_at?: string;
          created_by?: string | null;
          doc_type?: string;
          effective_from?: string;
          file_name?: string | null;
          file_path?: string | null;
          id?: string;
          is_active?: boolean;
          title?: string;
          updated_at?: string;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lease_documents_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      ledger_transactions: {
        Row: {
          accommodation_id: string | null;
          amount: number;
          counterparty: string | null;
          created_at: string;
          description: string | null;
          direction: Database["public"]["Enums"]["ledger_direction"];
          disbursement_id: string | null;
          funder_id: string | null;
          id: string;
          maintenance_request_id: string | null;
          reference: string | null;
          source: Database["public"]["Enums"]["ledger_source"];
          student_id: string | null;
          txn_date: string;
        };
        Insert: {
          accommodation_id?: string | null;
          amount: number;
          counterparty?: string | null;
          created_at?: string;
          description?: string | null;
          direction: Database["public"]["Enums"]["ledger_direction"];
          disbursement_id?: string | null;
          funder_id?: string | null;
          id?: string;
          maintenance_request_id?: string | null;
          reference?: string | null;
          source: Database["public"]["Enums"]["ledger_source"];
          student_id?: string | null;
          txn_date?: string;
        };
        Update: {
          accommodation_id?: string | null;
          amount?: number;
          counterparty?: string | null;
          created_at?: string;
          description?: string | null;
          direction?: Database["public"]["Enums"]["ledger_direction"];
          disbursement_id?: string | null;
          funder_id?: string | null;
          id?: string;
          maintenance_request_id?: string | null;
          reference?: string | null;
          source?: Database["public"]["Enums"]["ledger_source"];
          student_id?: string | null;
          txn_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ledger_transactions_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ledger_transactions_disbursement_id_fkey";
            columns: ["disbursement_id"];
            isOneToOne: false;
            referencedRelation: "disbursements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ledger_transactions_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ledger_transactions_maintenance_request_id_fkey";
            columns: ["maintenance_request_id"];
            isOneToOne: false;
            referencedRelation: "maintenance_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ledger_transactions_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      login_attempts: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          reason: string | null;
          succeeded: boolean;
          user_agent: string | null;
        };
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          reason?: string | null;
          succeeded?: boolean;
          user_agent?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          reason?: string | null;
          succeeded?: boolean;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      maintenance_alert_events: {
        Row: {
          accommodation_id: string | null;
          breached: string[];
          building_name: string;
          channel: string;
          created_at: string;
          error: string | null;
          id: string;
          open_count: number;
          owner_user_id: string;
          recipients: string[];
          risk_score: number;
          status: string;
          urgent_count: number;
        };
        Insert: {
          accommodation_id?: string | null;
          breached?: string[];
          building_name: string;
          channel?: string;
          created_at?: string;
          error?: string | null;
          id?: string;
          open_count?: number;
          owner_user_id: string;
          recipients?: string[];
          risk_score?: number;
          status?: string;
          urgent_count?: number;
        };
        Update: {
          accommodation_id?: string | null;
          breached?: string[];
          building_name?: string;
          channel?: string;
          created_at?: string;
          error?: string | null;
          id?: string;
          open_count?: number;
          owner_user_id?: string;
          recipients?: string[];
          risk_score?: number;
          status?: string;
          urgent_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "maintenance_alert_events_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      maintenance_alert_settings: {
        Row: {
          cooldown_hours: number;
          created_at: string;
          email_enabled: boolean;
          enabled: boolean;
          extra_recipients: string[];
          id: string;
          in_app_enabled: boolean;
          last_checked_at: string | null;
          open_threshold: number;
          owner_user_id: string;
          score_threshold: number;
          updated_at: string;
          urgent_threshold: number;
        };
        Insert: {
          cooldown_hours?: number;
          created_at?: string;
          email_enabled?: boolean;
          enabled?: boolean;
          extra_recipients?: string[];
          id?: string;
          in_app_enabled?: boolean;
          last_checked_at?: string | null;
          open_threshold?: number;
          owner_user_id: string;
          score_threshold?: number;
          updated_at?: string;
          urgent_threshold?: number;
        };
        Update: {
          cooldown_hours?: number;
          created_at?: string;
          email_enabled?: boolean;
          enabled?: boolean;
          extra_recipients?: string[];
          id?: string;
          in_app_enabled?: boolean;
          last_checked_at?: string | null;
          open_threshold?: number;
          owner_user_id?: string;
          score_threshold?: number;
          updated_at?: string;
          urgent_threshold?: number;
        };
        Relationships: [];
      };
      maintenance_cost_items: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string;
          id: string;
          kind: string;
          line_total: number | null;
          quantity: number;
          request_id: string;
          unit_amount: number;
          updated_at: string;
          vat_applicable: boolean;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description: string;
          id?: string;
          kind?: string;
          line_total?: number | null;
          quantity?: number;
          request_id: string;
          unit_amount?: number;
          updated_at?: string;
          vat_applicable?: boolean;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          id?: string;
          kind?: string;
          line_total?: number | null;
          quantity?: number;
          request_id?: string;
          unit_amount?: number;
          updated_at?: string;
          vat_applicable?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "maintenance_cost_items_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "maintenance_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      maintenance_digest_runs: {
        Row: {
          buildings_covered: number;
          channel: string;
          created_at: string;
          error: string | null;
          id: string;
          open_issues: number;
          owner_user_id: string;
          recipients: string[];
          status: string;
          summary: string | null;
        };
        Insert: {
          buildings_covered?: number;
          channel?: string;
          created_at?: string;
          error?: string | null;
          id?: string;
          open_issues?: number;
          owner_user_id: string;
          recipients?: string[];
          status?: string;
          summary?: string | null;
        };
        Update: {
          buildings_covered?: number;
          channel?: string;
          created_at?: string;
          error?: string | null;
          id?: string;
          open_issues?: number;
          owner_user_id?: string;
          recipients?: string[];
          status?: string;
          summary?: string | null;
        };
        Relationships: [];
      };
      maintenance_digest_settings: {
        Row: {
          created_at: string;
          email_enabled: boolean;
          extra_recipients: string[];
          frequency: string;
          id: string;
          in_app_enabled: boolean;
          last_sent_at: string | null;
          next_due_at: string | null;
          owner_user_id: string;
          updated_at: string;
          window_months: number;
        };
        Insert: {
          created_at?: string;
          email_enabled?: boolean;
          extra_recipients?: string[];
          frequency?: string;
          id?: string;
          in_app_enabled?: boolean;
          last_sent_at?: string | null;
          next_due_at?: string | null;
          owner_user_id: string;
          updated_at?: string;
          window_months?: number;
        };
        Update: {
          created_at?: string;
          email_enabled?: boolean;
          extra_recipients?: string[];
          frequency?: string;
          id?: string;
          in_app_enabled?: boolean;
          last_sent_at?: string | null;
          next_due_at?: string | null;
          owner_user_id?: string;
          updated_at?: string;
          window_months?: number;
        };
        Relationships: [];
      };
      maintenance_forecast_feedback: {
        Row: {
          accommodation_id: string | null;
          building_label: string;
          created_at: string;
          id: string;
          notes: string | null;
          outcome: string;
          predicted_score: number;
          recorded_by: string;
          target_key: string;
          target_label: string;
          target_type: string;
          updated_at: string;
          window_months: number;
        };
        Insert: {
          accommodation_id?: string | null;
          building_label?: string;
          created_at?: string;
          id?: string;
          notes?: string | null;
          outcome: string;
          predicted_score?: number;
          recorded_by?: string;
          target_key: string;
          target_label: string;
          target_type: string;
          updated_at?: string;
          window_months?: number;
        };
        Update: {
          accommodation_id?: string | null;
          building_label?: string;
          created_at?: string;
          id?: string;
          notes?: string | null;
          outcome?: string;
          predicted_score?: number;
          recorded_by?: string;
          target_key?: string;
          target_label?: string;
          target_type?: string;
          updated_at?: string;
          window_months?: number;
        };
        Relationships: [
          {
            foreignKeyName: "maintenance_forecast_feedback_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      maintenance_job_documents: {
        Row: {
          amount: number | null;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          file_name: string | null;
          file_path: string | null;
          id: string;
          kind: string;
          notes: string | null;
          paid_at: string | null;
          payment_reference: string | null;
          provider_id: string | null;
          reference: string | null;
          request_id: string;
          status: string;
          updated_at: string;
          uploaded_by: string | null;
        };
        Insert: {
          amount?: number | null;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          file_name?: string | null;
          file_path?: string | null;
          id?: string;
          kind: string;
          notes?: string | null;
          paid_at?: string | null;
          payment_reference?: string | null;
          provider_id?: string | null;
          reference?: string | null;
          request_id: string;
          status?: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          amount?: number | null;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          file_name?: string | null;
          file_path?: string | null;
          id?: string;
          kind?: string;
          notes?: string | null;
          paid_at?: string | null;
          payment_reference?: string | null;
          provider_id?: string | null;
          reference?: string | null;
          request_id?: string;
          status?: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "maintenance_job_documents_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "service_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "maintenance_job_documents_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "maintenance_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      maintenance_quotes: {
        Row: {
          amount: number;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_reason: string | null;
          file_path: string | null;
          id: string;
          lead_time_days: number | null;
          notes: string | null;
          provider_id: string | null;
          provider_name: string | null;
          request_id: string;
          status: string;
          submitted_by: string | null;
          updated_at: string;
          valid_until: string | null;
        };
        Insert: {
          amount: number;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          file_path?: string | null;
          id?: string;
          lead_time_days?: number | null;
          notes?: string | null;
          provider_id?: string | null;
          provider_name?: string | null;
          request_id: string;
          status?: string;
          submitted_by?: string | null;
          updated_at?: string;
          valid_until?: string | null;
        };
        Update: {
          amount?: number;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          file_path?: string | null;
          id?: string;
          lead_time_days?: number | null;
          notes?: string | null;
          provider_id?: string | null;
          provider_name?: string | null;
          request_id?: string;
          status?: string;
          submitted_by?: string | null;
          updated_at?: string;
          valid_until?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "maintenance_quotes_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "service_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "maintenance_quotes_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "maintenance_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      maintenance_request_audit: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_user_id: string | null;
          created_at: string;
          id: string;
          new_value: Json | null;
          old_value: Json | null;
          request_id: string;
          summary: string;
        };
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          new_value?: Json | null;
          old_value?: Json | null;
          request_id: string;
          summary: string;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          new_value?: Json | null;
          old_value?: Json | null;
          request_id?: string;
          summary?: string;
        };
        Relationships: [
          {
            foreignKeyName: "maintenance_request_audit_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "maintenance_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      maintenance_requests: {
        Row: {
          accommodation_id: string;
          ap_photo_path: string | null;
          area_type: Database["public"]["Enums"]["maintenance_area_type"];
          assigned_at: string | null;
          assigned_provider_id: string | null;
          category: Database["public"]["Enums"]["maintenance_category"];
          common_area: string | null;
          completed_at: string | null;
          completed_by_name: string | null;
          completion_approval_notes: string | null;
          completion_approved_at: string | null;
          completion_approved_by: string | null;
          completion_submitted_at: string | null;
          completion_token: string;
          created_at: string;
          description: string | null;
          due_at: string | null;
          final_cost: number | null;
          ict_subcategory: string | null;
          id: string;
          invoice_amount: number | null;
          invoice_file_name: string | null;
          invoice_file_path: string | null;
          invoice_labour_amount: number | null;
          invoice_materials_amount: number | null;
          invoice_number: string | null;
          invoice_submitted_at: string | null;
          invoice_vat_amount: number | null;
          job_card_number: string | null;
          paid_at: string | null;
          payment_request_id: string | null;
          photo_paths: string[];
          priority: Database["public"]["Enums"]["maintenance_priority"];
          provider_accepted_by: string | null;
          provider_acknowledged_at: string | null;
          provider_notes: string | null;
          quote_amount: number | null;
          quote_decided_at: string | null;
          quote_decided_by: string | null;
          quote_decision_notes: string | null;
          quote_labour_amount: number | null;
          quote_materials_amount: number | null;
          quote_notes: string | null;
          quote_status: string;
          quote_submitted_at: string | null;
          quoted_cost: number | null;
          reporter_contact: string | null;
          reporter_name: string | null;
          reporter_role: Database["public"]["Enums"]["maintenance_reporter_role"];
          room_id: string | null;
          scheduled_for: string | null;
          speed_test_id: string | null;
          status: Database["public"]["Enums"]["maintenance_status"];
          student_id: string | null;
          title: string;
          updated_at: string;
          work_started_at: string | null;
        };
        Insert: {
          accommodation_id: string;
          ap_photo_path?: string | null;
          area_type?: Database["public"]["Enums"]["maintenance_area_type"];
          assigned_at?: string | null;
          assigned_provider_id?: string | null;
          category?: Database["public"]["Enums"]["maintenance_category"];
          common_area?: string | null;
          completed_at?: string | null;
          completed_by_name?: string | null;
          completion_approval_notes?: string | null;
          completion_approved_at?: string | null;
          completion_approved_by?: string | null;
          completion_submitted_at?: string | null;
          completion_token?: string;
          created_at?: string;
          description?: string | null;
          due_at?: string | null;
          final_cost?: number | null;
          ict_subcategory?: string | null;
          id?: string;
          invoice_amount?: number | null;
          invoice_file_name?: string | null;
          invoice_file_path?: string | null;
          invoice_labour_amount?: number | null;
          invoice_materials_amount?: number | null;
          invoice_number?: string | null;
          invoice_submitted_at?: string | null;
          invoice_vat_amount?: number | null;
          job_card_number?: string | null;
          paid_at?: string | null;
          payment_request_id?: string | null;
          photo_paths?: string[];
          priority?: Database["public"]["Enums"]["maintenance_priority"];
          provider_accepted_by?: string | null;
          provider_acknowledged_at?: string | null;
          provider_notes?: string | null;
          quote_amount?: number | null;
          quote_decided_at?: string | null;
          quote_decided_by?: string | null;
          quote_decision_notes?: string | null;
          quote_labour_amount?: number | null;
          quote_materials_amount?: number | null;
          quote_notes?: string | null;
          quote_status?: string;
          quote_submitted_at?: string | null;
          quoted_cost?: number | null;
          reporter_contact?: string | null;
          reporter_name?: string | null;
          reporter_role?: Database["public"]["Enums"]["maintenance_reporter_role"];
          room_id?: string | null;
          scheduled_for?: string | null;
          speed_test_id?: string | null;
          status?: Database["public"]["Enums"]["maintenance_status"];
          student_id?: string | null;
          title: string;
          updated_at?: string;
          work_started_at?: string | null;
        };
        Update: {
          accommodation_id?: string;
          ap_photo_path?: string | null;
          area_type?: Database["public"]["Enums"]["maintenance_area_type"];
          assigned_at?: string | null;
          assigned_provider_id?: string | null;
          category?: Database["public"]["Enums"]["maintenance_category"];
          common_area?: string | null;
          completed_at?: string | null;
          completed_by_name?: string | null;
          completion_approval_notes?: string | null;
          completion_approved_at?: string | null;
          completion_approved_by?: string | null;
          completion_submitted_at?: string | null;
          completion_token?: string;
          created_at?: string;
          description?: string | null;
          due_at?: string | null;
          final_cost?: number | null;
          ict_subcategory?: string | null;
          id?: string;
          invoice_amount?: number | null;
          invoice_file_name?: string | null;
          invoice_file_path?: string | null;
          invoice_labour_amount?: number | null;
          invoice_materials_amount?: number | null;
          invoice_number?: string | null;
          invoice_submitted_at?: string | null;
          invoice_vat_amount?: number | null;
          job_card_number?: string | null;
          paid_at?: string | null;
          payment_request_id?: string | null;
          photo_paths?: string[];
          priority?: Database["public"]["Enums"]["maintenance_priority"];
          provider_accepted_by?: string | null;
          provider_acknowledged_at?: string | null;
          provider_notes?: string | null;
          quote_amount?: number | null;
          quote_decided_at?: string | null;
          quote_decided_by?: string | null;
          quote_decision_notes?: string | null;
          quote_labour_amount?: number | null;
          quote_materials_amount?: number | null;
          quote_notes?: string | null;
          quote_status?: string;
          quote_submitted_at?: string | null;
          quoted_cost?: number | null;
          reporter_contact?: string | null;
          reporter_name?: string | null;
          reporter_role?: Database["public"]["Enums"]["maintenance_reporter_role"];
          room_id?: string | null;
          scheduled_for?: string | null;
          speed_test_id?: string | null;
          status?: Database["public"]["Enums"]["maintenance_status"];
          student_id?: string | null;
          title?: string;
          updated_at?: string;
          work_started_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "maintenance_requests_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "maintenance_requests_assigned_provider_id_fkey";
            columns: ["assigned_provider_id"];
            isOneToOne: false;
            referencedRelation: "service_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "maintenance_requests_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "maintenance_requests_speed_test_id_fkey";
            columns: ["speed_test_id"];
            isOneToOne: false;
            referencedRelation: "internet_speed_tests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "maintenance_requests_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      message_events: {
        Row: {
          created_at: string;
          detail: string | null;
          id: string;
          message_id: string;
          occurred_at: string;
          provider_ref: string | null;
          source: string;
          status: string;
        };
        Insert: {
          created_at?: string;
          detail?: string | null;
          id?: string;
          message_id: string;
          occurred_at?: string;
          provider_ref?: string | null;
          source?: string;
          status: string;
        };
        Update: {
          created_at?: string;
          detail?: string | null;
          id?: string;
          message_id?: string;
          occurred_at?: string;
          provider_ref?: string | null;
          source?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "message_events_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "message_log";
            referencedColumns: ["id"];
          },
        ];
      };
      message_log: {
        Row: {
          body: string;
          channel: string;
          context: string | null;
          created_at: string;
          delivered_at: string | null;
          error: string | null;
          failed_at: string | null;
          id: string;
          provider_ref: string | null;
          read_at: string | null;
          recipient: string;
          status: string;
          subject: string | null;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          body: string;
          channel: string;
          context?: string | null;
          created_at?: string;
          delivered_at?: string | null;
          error?: string | null;
          failed_at?: string | null;
          id?: string;
          provider_ref?: string | null;
          read_at?: string | null;
          recipient: string;
          status?: string;
          subject?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          body?: string;
          channel?: string;
          context?: string | null;
          created_at?: string;
          delivered_at?: string | null;
          error?: string | null;
          failed_at?: string | null;
          id?: string;
          provider_ref?: string | null;
          read_at?: string | null;
          recipient?: string;
          status?: string;
          subject?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      nexus_audit_log: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_user_id: string | null;
          created_at: string;
          entity: string;
          entity_id: string | null;
          entity_label: string | null;
          id: string;
          new_value: Json | null;
          old_value: Json | null;
          org_id: string | null;
          org_name: string | null;
          summary: string;
        };
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          entity: string;
          entity_id?: string | null;
          entity_label?: string | null;
          id?: string;
          new_value?: Json | null;
          old_value?: Json | null;
          org_id?: string | null;
          org_name?: string | null;
          summary: string;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          entity?: string;
          entity_id?: string | null;
          entity_label?: string | null;
          id?: string;
          new_value?: Json | null;
          old_value?: Json | null;
          org_id?: string | null;
          org_name?: string | null;
          summary?: string;
        };
        Relationships: [];
      };
      notification_branding: {
        Row: {
          brand_color: string;
          contact_email: string | null;
          contact_phone: string | null;
          contact_site: string | null;
          email_body_template: string;
          email_subject_template: string;
          id: string;
          logo_url: string | null;
          sender_name: string;
          sign_off: string;
          singleton: boolean;
          updated_at: string;
          updated_by: string | null;
          whatsapp_body_template: string;
        };
        Insert: {
          brand_color?: string;
          contact_email?: string | null;
          contact_phone?: string | null;
          contact_site?: string | null;
          email_body_template?: string;
          email_subject_template?: string;
          id?: string;
          logo_url?: string | null;
          sender_name?: string;
          sign_off?: string;
          singleton?: boolean;
          updated_at?: string;
          updated_by?: string | null;
          whatsapp_body_template?: string;
        };
        Update: {
          brand_color?: string;
          contact_email?: string | null;
          contact_phone?: string | null;
          contact_site?: string | null;
          email_body_template?: string;
          email_subject_template?: string;
          id?: string;
          logo_url?: string | null;
          sender_name?: string;
          sign_off?: string;
          singleton?: boolean;
          updated_at?: string;
          updated_by?: string | null;
          whatsapp_body_template?: string;
        };
        Relationships: [];
      };
      notification_preferences: {
        Row: {
          created_at: string;
          enabled: boolean;
          event_type: string;
          id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          enabled?: boolean;
          event_type: string;
          id?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          enabled?: boolean;
          event_type?: string;
          id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          body: string | null;
          category: string;
          created_at: string;
          event_type: string;
          id: string;
          link: string | null;
          metadata: Json | null;
          read_at: string | null;
          title: string;
          user_id: string;
        };
        Insert: {
          body?: string | null;
          category: string;
          created_at?: string;
          event_type: string;
          id?: string;
          link?: string | null;
          metadata?: Json | null;
          read_at?: string | null;
          title: string;
          user_id: string;
        };
        Update: {
          body?: string | null;
          category?: string;
          created_at?: string;
          event_type?: string;
          id?: string;
          link?: string | null;
          metadata?: Json | null;
          read_at?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      opportunities: {
        Row: {
          alumni_id: string | null;
          alumni_partner_id: string | null;
          application_url: string | null;
          closes_at: string | null;
          created_at: string;
          description: string | null;
          documents_required: string[];
          eligibility: Json;
          employer_id: string | null;
          id: string;
          is_active: boolean;
          location: string | null;
          opens_at: string | null;
          posted_by: string | null;
          provider_org: string;
          province: string | null;
          review_note: string | null;
          review_status: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          sector: string | null;
          source: Database["public"]["Enums"]["opportunity_source"];
          title: string;
          type: Database["public"]["Enums"]["opportunity_type"];
          university_id: string | null;
          updated_at: string;
        };
        Insert: {
          alumni_id?: string | null;
          alumni_partner_id?: string | null;
          application_url?: string | null;
          closes_at?: string | null;
          created_at?: string;
          description?: string | null;
          documents_required?: string[];
          eligibility?: Json;
          employer_id?: string | null;
          id?: string;
          is_active?: boolean;
          location?: string | null;
          opens_at?: string | null;
          posted_by?: string | null;
          provider_org: string;
          province?: string | null;
          review_note?: string | null;
          review_status?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          sector?: string | null;
          source?: Database["public"]["Enums"]["opportunity_source"];
          title: string;
          type: Database["public"]["Enums"]["opportunity_type"];
          university_id?: string | null;
          updated_at?: string;
        };
        Update: {
          alumni_id?: string | null;
          alumni_partner_id?: string | null;
          application_url?: string | null;
          closes_at?: string | null;
          created_at?: string;
          description?: string | null;
          documents_required?: string[];
          eligibility?: Json;
          employer_id?: string | null;
          id?: string;
          is_active?: boolean;
          location?: string | null;
          opens_at?: string | null;
          posted_by?: string | null;
          provider_org?: string;
          province?: string | null;
          review_note?: string | null;
          review_status?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          sector?: string | null;
          source?: Database["public"]["Enums"]["opportunity_source"];
          title?: string;
          type?: Database["public"]["Enums"]["opportunity_type"];
          university_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "opportunities_alumni_id_fkey";
            columns: ["alumni_id"];
            isOneToOne: false;
            referencedRelation: "alumni";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "opportunities_alumni_partner_id_fkey";
            columns: ["alumni_partner_id"];
            isOneToOne: false;
            referencedRelation: "alumni_partners";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "opportunities_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employer_orgs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "opportunities_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      opportunity_applications: {
        Row: {
          applied_at: string | null;
          created_at: string;
          id: string;
          notes: string | null;
          opportunity_id: string;
          status: Database["public"]["Enums"]["opportunity_app_status"];
          updated_at: string;
          user_id: string;
        };
        Insert: {
          applied_at?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          opportunity_id: string;
          status?: Database["public"]["Enums"]["opportunity_app_status"];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          applied_at?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          opportunity_id?: string;
          status?: Database["public"]["Enums"]["opportunity_app_status"];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "opportunity_applications_opportunity_id_fkey";
            columns: ["opportunity_id"];
            isOneToOne: false;
            referencedRelation: "opportunities";
            referencedColumns: ["id"];
          },
        ];
      };
      opportunity_events: {
        Row: {
          created_at: string;
          event_type: string;
          id: string;
          opportunity_id: string;
          referrer: string | null;
          session_id: string | null;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          event_type: string;
          id?: string;
          opportunity_id: string;
          referrer?: string | null;
          session_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          event_type?: string;
          id?: string;
          opportunity_id?: string;
          referrer?: string | null;
          session_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "opportunity_events_opportunity_id_fkey";
            columns: ["opportunity_id"];
            isOneToOne: false;
            referencedRelation: "opportunities";
            referencedColumns: ["id"];
          },
        ];
      };
      opportunity_matches: {
        Row: {
          id: string;
          matched_at: string;
          opportunity_id: string;
          reason: string | null;
          score: number;
          user_id: string;
        };
        Insert: {
          id?: string;
          matched_at?: string;
          opportunity_id: string;
          reason?: string | null;
          score?: number;
          user_id: string;
        };
        Update: {
          id?: string;
          matched_at?: string;
          opportunity_id?: string;
          reason?: string | null;
          score?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "opportunity_matches_opportunity_id_fkey";
            columns: ["opportunity_id"];
            isOneToOne: false;
            referencedRelation: "opportunities";
            referencedColumns: ["id"];
          },
        ];
      };
      opportunity_notifications: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          message: string;
          opportunity_id: string | null;
          read_at: string | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          kind: string;
          message: string;
          opportunity_id?: string | null;
          read_at?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          message?: string;
          opportunity_id?: string | null;
          read_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "opportunity_notifications_opportunity_id_fkey";
            columns: ["opportunity_id"];
            isOneToOne: false;
            referencedRelation: "opportunities";
            referencedColumns: ["id"];
          },
        ];
      };
      opportunity_scrape_runs: {
        Row: {
          created_at: string;
          created_count: number;
          error: string | null;
          finished_at: string | null;
          found_count: number;
          id: string;
          source_id: string | null;
          started_at: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_count?: number;
          error?: string | null;
          finished_at?: string | null;
          found_count?: number;
          id?: string;
          source_id?: string | null;
          started_at?: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_count?: number;
          error?: string | null;
          finished_at?: string | null;
          found_count?: number;
          id?: string;
          source_id?: string | null;
          started_at?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "opportunity_scrape_runs_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "opportunity_sources";
            referencedColumns: ["id"];
          },
        ];
      };
      opportunity_sources: {
        Row: {
          created_at: string;
          default_type: string;
          id: string;
          is_active: boolean;
          last_scraped_at: string | null;
          name: string;
          notes: string | null;
          updated_at: string;
          url: string;
        };
        Insert: {
          created_at?: string;
          default_type?: string;
          id?: string;
          is_active?: boolean;
          last_scraped_at?: string | null;
          name: string;
          notes?: string | null;
          updated_at?: string;
          url: string;
        };
        Update: {
          created_at?: string;
          default_type?: string;
          id?: string;
          is_active?: boolean;
          last_scraped_at?: string | null;
          name?: string;
          notes?: string | null;
          updated_at?: string;
          url?: string;
        };
        Relationships: [];
      };
      partner_verification_documents: {
        Row: {
          created_at: string;
          doc_type: string;
          file_name: string;
          file_path: string;
          file_size: number | null;
          id: string;
          mime_type: string | null;
          updated_at: string;
          user_id: string;
          verification_id: string;
        };
        Insert: {
          created_at?: string;
          doc_type: string;
          file_name: string;
          file_path: string;
          file_size?: number | null;
          id?: string;
          mime_type?: string | null;
          updated_at?: string;
          user_id: string;
          verification_id: string;
        };
        Update: {
          created_at?: string;
          doc_type?: string;
          file_name?: string;
          file_path?: string;
          file_size?: number | null;
          id?: string;
          mime_type?: string | null;
          updated_at?: string;
          user_id?: string;
          verification_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "partner_verification_documents_verification_id_fkey";
            columns: ["verification_id"];
            isOneToOne: false;
            referencedRelation: "partner_verifications";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_verifications: {
        Row: {
          contact_email: string | null;
          contact_person: string | null;
          contact_phone: string | null;
          created_at: string;
          declaration_accepted: boolean;
          focus_areas: string | null;
          fund_size: number | null;
          id: string;
          organization_name: string;
          partner_kind: Database["public"]["Enums"]["partner_kind"];
          physical_address: string | null;
          properties_count: number | null;
          province: string | null;
          registration_number: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          reviewer_notes: string | null;
          status: Database["public"]["Enums"]["partner_verification_status"];
          tax_number: string | null;
          total_rooms: number | null;
          updated_at: string;
          user_id: string;
          website: string | null;
          years_operating: number | null;
        };
        Insert: {
          contact_email?: string | null;
          contact_person?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          declaration_accepted?: boolean;
          focus_areas?: string | null;
          fund_size?: number | null;
          id?: string;
          organization_name: string;
          partner_kind: Database["public"]["Enums"]["partner_kind"];
          physical_address?: string | null;
          properties_count?: number | null;
          province?: string | null;
          registration_number?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewer_notes?: string | null;
          status?: Database["public"]["Enums"]["partner_verification_status"];
          tax_number?: string | null;
          total_rooms?: number | null;
          updated_at?: string;
          user_id: string;
          website?: string | null;
          years_operating?: number | null;
        };
        Update: {
          contact_email?: string | null;
          contact_person?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          declaration_accepted?: boolean;
          focus_areas?: string | null;
          fund_size?: number | null;
          id?: string;
          organization_name?: string;
          partner_kind?: Database["public"]["Enums"]["partner_kind"];
          physical_address?: string | null;
          properties_count?: number | null;
          province?: string | null;
          registration_number?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewer_notes?: string | null;
          status?: Database["public"]["Enums"]["partner_verification_status"];
          tax_number?: string | null;
          total_rooms?: number | null;
          updated_at?: string;
          user_id?: string;
          website?: string | null;
          years_operating?: number | null;
        };
        Relationships: [];
      };
      pay_allocations: {
        Row: {
          amount: number;
          bursary_id: string | null;
          category: string;
          created_at: string;
          created_by: string | null;
          id: string;
          merchant_id: string | null;
          notes: string | null;
          period_month: string;
          schedule_item_id: string | null;
          status: string;
          updated_at: string;
          wallet_id: string;
        };
        Insert: {
          amount: number;
          bursary_id?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          merchant_id?: string | null;
          notes?: string | null;
          period_month: string;
          schedule_item_id?: string | null;
          status?: string;
          updated_at?: string;
          wallet_id: string;
        };
        Update: {
          amount?: number;
          bursary_id?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          merchant_id?: string | null;
          notes?: string | null;
          period_month?: string;
          schedule_item_id?: string | null;
          status?: string;
          updated_at?: string;
          wallet_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_allocations_bursary_id_fkey";
            columns: ["bursary_id"];
            isOneToOne: false;
            referencedRelation: "bursaries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_allocations_merchant_id_fkey";
            columns: ["merchant_id"];
            isOneToOne: false;
            referencedRelation: "pay_merchants";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_allocations_schedule_item_id_fkey";
            columns: ["schedule_item_id"];
            isOneToOne: false;
            referencedRelation: "pay_schedule_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_allocations_wallet_id_fkey";
            columns: ["wallet_id"];
            isOneToOne: false;
            referencedRelation: "pay_wallets";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_authorizations: {
        Row: {
          accommodation_id: string | null;
          amount: number;
          authorized_at: string | null;
          category: string;
          created_at: string;
          created_by: string | null;
          escrow_condition: string | null;
          escrow_met_at: string | null;
          funder_directed: boolean;
          funder_directed_at: string | null;
          funder_directed_by: string | null;
          funder_direction_reason: string | null;
          id: string;
          invoice_id: string | null;
          merchant_confirmed_at: string | null;
          merchant_confirmed_by: string | null;
          merchant_id: string | null;
          notes: string | null;
          otp_code: string | null;
          otp_expires_at: string | null;
          period_month: string | null;
          qr_expires_at: string | null;
          qr_token: string | null;
          reference: string;
          rejected_reason: string | null;
          release_reference: string | null;
          released_at: string | null;
          released_by: string | null;
          schedule_item_id: string | null;
          status: string;
          student_id: string;
          updated_at: string;
          wallet_id: string;
        };
        Insert: {
          accommodation_id?: string | null;
          amount: number;
          authorized_at?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          escrow_condition?: string | null;
          escrow_met_at?: string | null;
          funder_directed?: boolean;
          funder_directed_at?: string | null;
          funder_directed_by?: string | null;
          funder_direction_reason?: string | null;
          id?: string;
          invoice_id?: string | null;
          merchant_confirmed_at?: string | null;
          merchant_confirmed_by?: string | null;
          merchant_id?: string | null;
          notes?: string | null;
          otp_code?: string | null;
          otp_expires_at?: string | null;
          period_month?: string | null;
          qr_expires_at?: string | null;
          qr_token?: string | null;
          reference?: string;
          rejected_reason?: string | null;
          release_reference?: string | null;
          released_at?: string | null;
          released_by?: string | null;
          schedule_item_id?: string | null;
          status?: string;
          student_id: string;
          updated_at?: string;
          wallet_id: string;
        };
        Update: {
          accommodation_id?: string | null;
          amount?: number;
          authorized_at?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          escrow_condition?: string | null;
          escrow_met_at?: string | null;
          funder_directed?: boolean;
          funder_directed_at?: string | null;
          funder_directed_by?: string | null;
          funder_direction_reason?: string | null;
          id?: string;
          invoice_id?: string | null;
          merchant_confirmed_at?: string | null;
          merchant_confirmed_by?: string | null;
          merchant_id?: string | null;
          notes?: string | null;
          otp_code?: string | null;
          otp_expires_at?: string | null;
          period_month?: string | null;
          qr_expires_at?: string | null;
          qr_token?: string | null;
          reference?: string;
          rejected_reason?: string | null;
          release_reference?: string | null;
          released_at?: string | null;
          released_by?: string | null;
          schedule_item_id?: string | null;
          status?: string;
          student_id?: string;
          updated_at?: string;
          wallet_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_authorizations_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_authorizations_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_authorizations_merchant_id_fkey";
            columns: ["merchant_id"];
            isOneToOne: false;
            referencedRelation: "pay_merchants";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_authorizations_schedule_item_id_fkey";
            columns: ["schedule_item_id"];
            isOneToOne: false;
            referencedRelation: "pay_schedule_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_authorizations_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_authorizations_wallet_id_fkey";
            columns: ["wallet_id"];
            isOneToOne: false;
            referencedRelation: "pay_wallets";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_authorization_attempt_limits: {
        Row: {
          actor_user_id: string;
          attempts: number;
          bucket: string;
          updated_at: string;
          window_started_at: string;
        };
        Insert: {
          actor_user_id: string;
          attempts?: number;
          bucket: string;
          updated_at?: string;
          window_started_at?: string;
        };
        Update: {
          actor_user_id?: string;
          attempts?: number;
          bucket?: string;
          updated_at?: string;
          window_started_at?: string;
        };
        Relationships: [];
      };
      pay_authorization_otp_codes: {
        Row: {
          authorization_id: string;
          code_hash: string;
          created_at: string;
          expires_at: string;
        };
        Insert: {
          authorization_id: string;
          code_hash: string;
          created_at?: string;
          expires_at: string;
        };
        Update: {
          authorization_id?: string;
          code_hash?: string;
          created_at?: string;
          expires_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_authorization_otp_codes_authorization_id_fkey";
            columns: ["authorization_id"];
            isOneToOne: true;
            referencedRelation: "pay_authorizations";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_bank_partners: {
        Row: {
          api_base_url: string | null;
          contact_email: string | null;
          contact_name: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          is_active: boolean;
          last_test_result: string | null;
          last_tested_at: string | null;
          mode: string;
          notes: string | null;
          partner_name: string;
          settlement_account_last4: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          api_base_url?: string | null;
          contact_email?: string | null;
          contact_name?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          last_test_result?: string | null;
          last_tested_at?: string | null;
          mode?: string;
          notes?: string | null;
          partner_name: string;
          settlement_account_last4?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          api_base_url?: string | null;
          contact_email?: string | null;
          contact_name?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          last_test_result?: string | null;
          last_tested_at?: string | null;
          mode?: string;
          notes?: string | null;
          partner_name?: string;
          settlement_account_last4?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      pay_batch_events: {
        Row: {
          action: string;
          actor_id: string | null;
          batch_id: string;
          created_at: string;
          detail: Json;
          id: string;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          batch_id: string;
          created_at?: string;
          detail?: Json;
          id?: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          batch_id?: string;
          created_at?: string;
          detail?: Json;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_batch_events_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "pay_batches";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_batch_items: {
        Row: {
          academic_term: string | null;
          accommodation_id: string | null;
          amendment_reason: string | null;
          amount: number;
          approved_amount: number | null;
          batch_id: string;
          beneficiary_code: string | null;
          beneficiary_name: string | null;
          carried_forward: boolean;
          category: string;
          created_at: string;
          created_by: string | null;
          effective_date: string | null;
          email: string | null;
          end_date: string | null;
          full_name: string;
          funder_approval_required: boolean;
          funder_approval_status: string;
          funder_code: string | null;
          funder_id: string | null;
          id: string;
          id_number: string | null;
          invoice_reference: string | null;
          merchant_id: string | null;
          mobile_number: string | null;
          payment_purpose: string | null;
          period_month: string;
          programme_code: string | null;
          record_action: string;
          recurring: boolean;
          source_row: number | null;
          sponsor_reference: string;
          start_date: string | null;
          status: string;
          student_bank_status: string;
          student_id: string | null;
          student_number: string | null;
          supporting_document_reference: string | null;
          university_code: string | null;
          updated_at: string;
          validation_errors: Json;
        };
        Insert: {
          academic_term?: string | null;
          accommodation_id?: string | null;
          amendment_reason?: string | null;
          amount?: number;
          approved_amount?: number | null;
          batch_id: string;
          beneficiary_code?: string | null;
          beneficiary_name?: string | null;
          carried_forward?: boolean;
          category: string;
          created_at?: string;
          created_by?: string | null;
          effective_date?: string | null;
          email?: string | null;
          end_date?: string | null;
          full_name: string;
          funder_approval_required?: boolean;
          funder_approval_status?: string;
          funder_code?: string | null;
          funder_id?: string | null;
          id?: string;
          id_number?: string | null;
          invoice_reference?: string | null;
          merchant_id?: string | null;
          mobile_number?: string | null;
          payment_purpose?: string | null;
          period_month: string;
          programme_code?: string | null;
          record_action?: string;
          recurring?: boolean;
          source_row?: number | null;
          sponsor_reference: string;
          start_date?: string | null;
          status?: string;
          student_bank_status?: string;
          student_id?: string | null;
          student_number?: string | null;
          supporting_document_reference?: string | null;
          university_code?: string | null;
          updated_at?: string;
          validation_errors?: Json;
        };
        Update: {
          academic_term?: string | null;
          accommodation_id?: string | null;
          amendment_reason?: string | null;
          amount?: number;
          approved_amount?: number | null;
          batch_id?: string;
          beneficiary_code?: string | null;
          beneficiary_name?: string | null;
          carried_forward?: boolean;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          effective_date?: string | null;
          email?: string | null;
          end_date?: string | null;
          full_name?: string;
          funder_approval_required?: boolean;
          funder_approval_status?: string;
          funder_code?: string | null;
          funder_id?: string | null;
          id?: string;
          id_number?: string | null;
          invoice_reference?: string | null;
          merchant_id?: string | null;
          mobile_number?: string | null;
          payment_purpose?: string | null;
          period_month?: string;
          programme_code?: string | null;
          record_action?: string;
          recurring?: boolean;
          source_row?: number | null;
          sponsor_reference?: string;
          start_date?: string | null;
          status?: string;
          student_bank_status?: string;
          student_id?: string | null;
          student_number?: string | null;
          supporting_document_reference?: string | null;
          university_code?: string | null;
          updated_at?: string;
          validation_errors?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "pay_batch_items_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_batch_items_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "pay_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_batch_items_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_batch_items_merchant_id_fkey";
            columns: ["merchant_id"];
            isOneToOne: false;
            referencedRelation: "pay_merchants";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_batch_items_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_batches: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          created_at: string;
          created_by: string | null;
          decision_reason: string | null;
          funder_id: string | null;
          id: string;
          is_initial_register: boolean;
          notes: string | null;
          period_month: string;
          prepared_at: string;
          prepared_by: string | null;
          programme_code: string | null;
          reference: string;
          rejected_at: string | null;
          rejected_by: string | null;
          status: string;
          submitted_at: string | null;
          submitted_by: string | null;
          title: string | null;
          university_id: string;
          updated_at: string;
        };
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          decision_reason?: string | null;
          funder_id?: string | null;
          id?: string;
          is_initial_register?: boolean;
          notes?: string | null;
          period_month: string;
          prepared_at?: string;
          prepared_by?: string | null;
          programme_code?: string | null;
          reference: string;
          rejected_at?: string | null;
          rejected_by?: string | null;
          status?: string;
          submitted_at?: string | null;
          submitted_by?: string | null;
          title?: string | null;
          university_id: string;
          updated_at?: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          decision_reason?: string | null;
          funder_id?: string | null;
          id?: string;
          is_initial_register?: boolean;
          notes?: string | null;
          period_month?: string;
          prepared_at?: string;
          prepared_by?: string | null;
          programme_code?: string | null;
          reference?: string;
          rejected_at?: string | null;
          rejected_by?: string | null;
          status?: string;
          submitted_at?: string | null;
          submitted_by?: string | null;
          title?: string | null;
          university_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_batches_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_batches_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_escrow_account_events: {
        Row: {
          account_id: string;
          action: string;
          actor_id: string | null;
          created_at: string;
          detail: Json;
          id: string;
        };
        Insert: {
          account_id: string;
          action: string;
          actor_id?: string | null;
          created_at?: string;
          detail?: Json;
          id?: string;
        };
        Update: {
          account_id?: string;
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          detail?: Json;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_escrow_account_events_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "pay_escrow_accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_escrow_accounts: {
        Row: {
          academic_year: string | null;
          accommodation_id: string | null;
          account_holder: string | null;
          account_number_last4: string | null;
          agent_assigned_at: string | null;
          agent_assigned_by: string | null;
          agent_user_id: string | null;
          approved_at: string | null;
          approved_by: string | null;
          auto_approve_below: number;
          bank_name: string | null;
          bank_partner_id: string | null;
          bank_status: string;
          bank_verification_reference: string | null;
          bank_verified_at: string | null;
          bank_verified_by: string | null;
          branch_code: string | null;
          campus_id: string | null;
          category: string;
          close_reason: string | null;
          closed_at: string | null;
          closed_by: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          decision_notes: string | null;
          funder_id: string | null;
          id: string;
          name: string;
          opening_balance: number;
          programme_code: string | null;
          purpose: string | null;
          require_agent_approval: boolean;
          require_finance_approval: boolean;
          status: string;
          submitted_at: string | null;
          submitted_by: string | null;
          university_id: string | null;
          updated_at: string;
        };
        Insert: {
          academic_year?: string | null;
          accommodation_id?: string | null;
          account_holder?: string | null;
          account_number_last4?: string | null;
          agent_assigned_at?: string | null;
          agent_assigned_by?: string | null;
          agent_user_id?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
          auto_approve_below?: number;
          bank_name?: string | null;
          bank_partner_id?: string | null;
          bank_status?: string;
          bank_verification_reference?: string | null;
          bank_verified_at?: string | null;
          bank_verified_by?: string | null;
          branch_code?: string | null;
          campus_id?: string | null;
          category?: string;
          close_reason?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          decision_notes?: string | null;
          funder_id?: string | null;
          id?: string;
          name: string;
          opening_balance?: number;
          programme_code?: string | null;
          purpose?: string | null;
          require_agent_approval?: boolean;
          require_finance_approval?: boolean;
          status?: string;
          submitted_at?: string | null;
          submitted_by?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Update: {
          academic_year?: string | null;
          accommodation_id?: string | null;
          account_holder?: string | null;
          account_number_last4?: string | null;
          agent_assigned_at?: string | null;
          agent_assigned_by?: string | null;
          agent_user_id?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
          auto_approve_below?: number;
          bank_name?: string | null;
          bank_partner_id?: string | null;
          bank_status?: string;
          bank_verification_reference?: string | null;
          bank_verified_at?: string | null;
          bank_verified_by?: string | null;
          branch_code?: string | null;
          campus_id?: string | null;
          category?: string;
          close_reason?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          decision_notes?: string | null;
          funder_id?: string | null;
          id?: string;
          name?: string;
          opening_balance?: number;
          programme_code?: string | null;
          purpose?: string | null;
          require_agent_approval?: boolean;
          require_finance_approval?: boolean;
          status?: string;
          submitted_at?: string | null;
          submitted_by?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_escrow_accounts_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_escrow_accounts_bank_partner_id_fkey";
            columns: ["bank_partner_id"];
            isOneToOne: false;
            referencedRelation: "pay_bank_partners";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_escrow_accounts_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_escrow_accounts_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_escrow_accounts_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_escrow_ledger: {
        Row: {
          account_id: string;
          amount: number;
          batch_item_id: string | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          disbursement_id: string | null;
          entry_type: string;
          id: string;
          reference: string | null;
        };
        Insert: {
          account_id: string;
          amount: number;
          batch_item_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          disbursement_id?: string | null;
          entry_type: string;
          id?: string;
          reference?: string | null;
        };
        Update: {
          account_id?: string;
          amount?: number;
          batch_item_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          disbursement_id?: string | null;
          entry_type?: string;
          id?: string;
          reference?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pay_escrow_ledger_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "pay_escrow_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_escrow_ledger_batch_item_id_fkey";
            columns: ["batch_item_id"];
            isOneToOne: false;
            referencedRelation: "pay_batch_items";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_events: {
        Row: {
          action: string;
          actor_id: string | null;
          actor_role: string | null;
          authorization_id: string | null;
          created_at: string;
          detail: Json;
          id: string;
          wallet_id: string | null;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          actor_role?: string | null;
          authorization_id?: string | null;
          created_at?: string;
          detail?: Json;
          id?: string;
          wallet_id?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          actor_role?: string | null;
          authorization_id?: string | null;
          created_at?: string;
          detail?: Json;
          id?: string;
          wallet_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pay_events_authorization_id_fkey";
            columns: ["authorization_id"];
            isOneToOne: false;
            referencedRelation: "pay_authorizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_events_wallet_id_fkey";
            columns: ["wallet_id"];
            isOneToOne: false;
            referencedRelation: "pay_wallets";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_exceptions: {
        Row: {
          actor_id: string | null;
          batch_id: string | null;
          code: string;
          created_at: string;
          escrow_account_id: string | null;
          id: string;
          payout_id: string | null;
          reason: string;
          resolved_at: string | null;
          resolved_by: string | null;
          scope: string;
        };
        Insert: {
          actor_id?: string | null;
          batch_id?: string | null;
          code: string;
          created_at?: string;
          escrow_account_id?: string | null;
          id?: string;
          payout_id?: string | null;
          reason: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          scope: string;
        };
        Update: {
          actor_id?: string | null;
          batch_id?: string | null;
          code?: string;
          created_at?: string;
          escrow_account_id?: string | null;
          id?: string;
          payout_id?: string | null;
          reason?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          scope?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_exceptions_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "pay_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_exceptions_escrow_account_id_fkey";
            columns: ["escrow_account_id"];
            isOneToOne: false;
            referencedRelation: "pay_escrow_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_exceptions_payout_id_fkey";
            columns: ["payout_id"];
            isOneToOne: false;
            referencedRelation: "pay_student_payouts";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_fee_rule_audit: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          id: string;
          new_rule: Json | null;
          old_rule: Json | null;
          reason: string | null;
          rule_id: string | null;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          id?: string;
          new_rule?: Json | null;
          old_rule?: Json | null;
          reason?: string | null;
          rule_id?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          id?: string;
          new_rule?: Json | null;
          old_rule?: Json | null;
          reason?: string | null;
          rule_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pay_fee_rule_audit_rule_id_fkey";
            columns: ["rule_id"];
            isOneToOne: false;
            referencedRelation: "pay_fee_rules";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_fee_rules: {
        Row: {
          category: string | null;
          created_at: string;
          created_by: string | null;
          effective_from: string;
          effective_to: string | null;
          fee_payer: string;
          fee_type: string;
          fee_value: number;
          funder_id: string | null;
          id: string;
          is_active: boolean;
          max_amount: number | null;
          merchant_id: string | null;
          min_amount: number | null;
          name: string;
          notes: string | null;
          priority: number;
          programme_code: string | null;
          scope_type: string;
          university_id: string | null;
          updated_at: string;
          vat_treatment: string;
        };
        Insert: {
          category?: string | null;
          created_at?: string;
          created_by?: string | null;
          effective_from?: string;
          effective_to?: string | null;
          fee_payer?: string;
          fee_type?: string;
          fee_value?: number;
          funder_id?: string | null;
          id?: string;
          is_active?: boolean;
          max_amount?: number | null;
          merchant_id?: string | null;
          min_amount?: number | null;
          name: string;
          notes?: string | null;
          priority?: number;
          programme_code?: string | null;
          scope_type?: string;
          university_id?: string | null;
          updated_at?: string;
          vat_treatment?: string;
        };
        Update: {
          category?: string | null;
          created_at?: string;
          created_by?: string | null;
          effective_from?: string;
          effective_to?: string | null;
          fee_payer?: string;
          fee_type?: string;
          fee_value?: number;
          funder_id?: string | null;
          id?: string;
          is_active?: boolean;
          max_amount?: number | null;
          merchant_id?: string | null;
          min_amount?: number | null;
          name?: string;
          notes?: string | null;
          priority?: number;
          programme_code?: string | null;
          scope_type?: string;
          university_id?: string | null;
          updated_at?: string;
          vat_treatment?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_fee_rules_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_fee_rules_merchant_id_fkey";
            columns: ["merchant_id"];
            isOneToOne: false;
            referencedRelation: "pay_merchants";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_fee_rules_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_funding_allocations: {
        Row: {
          adjustments: number;
          approved_amount: number;
          category_id: string;
          committed_amount: number;
          created_at: string;
          created_by: string | null;
          expired_amount: number;
          id: string;
          notes: string | null;
          paid_amount: number;
          payment_frequency: string;
          profile_id: string;
          reversed_amount: number;
          status: string;
          suspension_reason: string | null;
          updated_at: string;
        };
        Insert: {
          adjustments?: number;
          approved_amount?: number;
          category_id: string;
          committed_amount?: number;
          created_at?: string;
          created_by?: string | null;
          expired_amount?: number;
          id?: string;
          notes?: string | null;
          paid_amount?: number;
          payment_frequency?: string;
          profile_id: string;
          reversed_amount?: number;
          status?: string;
          suspension_reason?: string | null;
          updated_at?: string;
        };
        Update: {
          adjustments?: number;
          approved_amount?: number;
          category_id?: string;
          committed_amount?: number;
          created_at?: string;
          created_by?: string | null;
          expired_amount?: number;
          id?: string;
          notes?: string | null;
          paid_amount?: number;
          payment_frequency?: string;
          profile_id?: string;
          reversed_amount?: number;
          status?: string;
          suspension_reason?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_funding_allocations_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "pay_funding_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_funding_allocations_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "pay_student_funding_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_funding_categories: {
        Row: {
          cash_withdrawal_allowed: boolean;
          code: string;
          created_at: string;
          created_by: string | null;
          description: string | null;
          documents_required: string[];
          eligible_beneficiaries: string[];
          end_date: string | null;
          funder_id: string | null;
          id: string;
          is_active: boolean;
          max_allocation: number | null;
          merchant_restricted: boolean;
          name: string;
          payment_destination: string;
          payment_frequency: string;
          requires_approval: boolean;
          sort_order: number;
          start_date: string | null;
          transfers_allowed: boolean;
          updated_at: string;
        };
        Insert: {
          cash_withdrawal_allowed?: boolean;
          code: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          documents_required?: string[];
          eligible_beneficiaries?: string[];
          end_date?: string | null;
          funder_id?: string | null;
          id?: string;
          is_active?: boolean;
          max_allocation?: number | null;
          merchant_restricted?: boolean;
          name: string;
          payment_destination?: string;
          payment_frequency?: string;
          requires_approval?: boolean;
          sort_order?: number;
          start_date?: string | null;
          transfers_allowed?: boolean;
          updated_at?: string;
        };
        Update: {
          cash_withdrawal_allowed?: boolean;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          documents_required?: string[];
          eligible_beneficiaries?: string[];
          end_date?: string | null;
          funder_id?: string | null;
          id?: string;
          is_active?: boolean;
          max_allocation?: number | null;
          merchant_restricted?: boolean;
          name?: string;
          payment_destination?: string;
          payment_frequency?: string;
          requires_approval?: boolean;
          sort_order?: number;
          start_date?: string | null;
          transfers_allowed?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_funding_categories_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_merchants: {
        Row: {
          accommodation_id: string | null;
          account_holder: string | null;
          account_number_last4: string | null;
          bank_name: string | null;
          bank_partner_id: string | null;
          bank_reference: string | null;
          bank_status: string;
          bank_verification_reference: string | null;
          bank_verified_at: string | null;
          bank_verified_by: string | null;
          branch_code: string | null;
          contact_email: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          merchant_code: string | null;
          merchant_type: string;
          name: string;
          notes: string | null;
          owner_user_id: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          accommodation_id?: string | null;
          account_holder?: string | null;
          account_number_last4?: string | null;
          bank_name?: string | null;
          bank_partner_id?: string | null;
          bank_reference?: string | null;
          bank_status?: string;
          bank_verification_reference?: string | null;
          bank_verified_at?: string | null;
          bank_verified_by?: string | null;
          branch_code?: string | null;
          contact_email?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          merchant_code?: string | null;
          merchant_type?: string;
          name: string;
          notes?: string | null;
          owner_user_id?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string | null;
          account_holder?: string | null;
          account_number_last4?: string | null;
          bank_name?: string | null;
          bank_partner_id?: string | null;
          bank_reference?: string | null;
          bank_status?: string;
          bank_verification_reference?: string | null;
          bank_verified_at?: string | null;
          bank_verified_by?: string | null;
          branch_code?: string | null;
          contact_email?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          merchant_code?: string | null;
          merchant_type?: string;
          name?: string;
          notes?: string | null;
          owner_user_id?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_merchants_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_merchants_bank_partner_id_fkey";
            columns: ["bank_partner_id"];
            isOneToOne: false;
            referencedRelation: "pay_bank_partners";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_notification_prefs: {
        Row: {
          created_at: string;
          email: boolean;
          email_body_template: string | null;
          email_subject_template: string | null;
          event_type: string;
          id: string;
          in_portal: boolean;
          sms: boolean;
          sms_body_template: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          email?: boolean;
          email_body_template?: string | null;
          email_subject_template?: string | null;
          event_type: string;
          id?: string;
          in_portal?: boolean;
          sms?: boolean;
          sms_body_template?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          email?: boolean;
          email_body_template?: string | null;
          email_subject_template?: string | null;
          event_type?: string;
          id?: string;
          in_portal?: boolean;
          sms?: boolean;
          sms_body_template?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      pay_payout_approvals: {
        Row: {
          agent_decided_at: string | null;
          agent_decided_by: string | null;
          agent_decision: string | null;
          agent_notes: string | null;
          agent_user_id: string | null;
          amount: number;
          authorization_id: string | null;
          created_at: string;
          escrow_account_id: string;
          finance_decided_at: string | null;
          finance_decided_by: string | null;
          finance_decision: string | null;
          finance_notes: string | null;
          id: string;
          payout_id: string | null;
          purpose: string | null;
          requested_by: string | null;
          require_agent: boolean;
          require_finance: boolean;
          status: string;
          student_id: string | null;
          updated_at: string;
        };
        Insert: {
          agent_decided_at?: string | null;
          agent_decided_by?: string | null;
          agent_decision?: string | null;
          agent_notes?: string | null;
          agent_user_id?: string | null;
          amount?: number;
          authorization_id?: string | null;
          created_at?: string;
          escrow_account_id: string;
          finance_decided_at?: string | null;
          finance_decided_by?: string | null;
          finance_decision?: string | null;
          finance_notes?: string | null;
          id?: string;
          payout_id?: string | null;
          purpose?: string | null;
          requested_by?: string | null;
          require_agent?: boolean;
          require_finance?: boolean;
          status?: string;
          student_id?: string | null;
          updated_at?: string;
        };
        Update: {
          agent_decided_at?: string | null;
          agent_decided_by?: string | null;
          agent_decision?: string | null;
          agent_notes?: string | null;
          agent_user_id?: string | null;
          amount?: number;
          authorization_id?: string | null;
          created_at?: string;
          escrow_account_id?: string;
          finance_decided_at?: string | null;
          finance_decided_by?: string | null;
          finance_decision?: string | null;
          finance_notes?: string | null;
          id?: string;
          payout_id?: string | null;
          purpose?: string | null;
          requested_by?: string | null;
          require_agent?: boolean;
          require_finance?: boolean;
          status?: string;
          student_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_payout_approvals_authorization_id_fkey";
            columns: ["authorization_id"];
            isOneToOne: false;
            referencedRelation: "pay_authorizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_payout_approvals_escrow_account_id_fkey";
            columns: ["escrow_account_id"];
            isOneToOne: false;
            referencedRelation: "pay_escrow_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_payout_approvals_payout_id_fkey";
            columns: ["payout_id"];
            isOneToOne: false;
            referencedRelation: "pay_student_payouts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_payout_approvals_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_payout_events: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_id: string | null;
          amount: number | null;
          created_at: string;
          detail: string | null;
          id: string;
          payout_id: string;
          reference: string | null;
        };
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_id?: string | null;
          amount?: number | null;
          created_at?: string;
          detail?: string | null;
          id?: string;
          payout_id: string;
          reference?: string | null;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_id?: string | null;
          amount?: number | null;
          created_at?: string;
          detail?: string | null;
          id?: string;
          payout_id?: string;
          reference?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pay_payout_events_payout_id_fkey";
            columns: ["payout_id"];
            isOneToOne: false;
            referencedRelation: "pay_student_payouts";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_schedule_items: {
        Row: {
          allocation_id: string | null;
          amount: number;
          authorization_id: string | null;
          created_at: string;
          id: string;
          note: string | null;
          period_month: string;
          processed_at: string | null;
          release_on: string;
          schedule_id: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          allocation_id?: string | null;
          amount: number;
          authorization_id?: string | null;
          created_at?: string;
          id?: string;
          note?: string | null;
          period_month: string;
          processed_at?: string | null;
          release_on: string;
          schedule_id: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          allocation_id?: string | null;
          amount?: number;
          authorization_id?: string | null;
          created_at?: string;
          id?: string;
          note?: string | null;
          period_month?: string;
          processed_at?: string | null;
          release_on?: string;
          schedule_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_schedule_items_allocation_id_fkey";
            columns: ["allocation_id"];
            isOneToOne: false;
            referencedRelation: "pay_allocations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_schedule_items_authorization_id_fkey";
            columns: ["authorization_id"];
            isOneToOne: false;
            referencedRelation: "pay_authorizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_schedule_items_schedule_id_fkey";
            columns: ["schedule_id"];
            isOneToOne: false;
            referencedRelation: "pay_schedules";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_schedules: {
        Row: {
          academic_year: number;
          auto_authorize: boolean;
          bursary_id: string | null;
          category: string;
          created_at: string;
          created_by: string | null;
          escrow_condition: string | null;
          id: string;
          manual_release: boolean;
          merchant_id: string | null;
          monthly_amount: number;
          months: number;
          notes: string | null;
          start_month: string;
          status: string;
          student_id: string;
          total_amount: number;
          updated_at: string;
          wallet_id: string;
        };
        Insert: {
          academic_year?: number;
          auto_authorize?: boolean;
          bursary_id?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          escrow_condition?: string | null;
          id?: string;
          manual_release?: boolean;
          merchant_id?: string | null;
          monthly_amount: number;
          months?: number;
          notes?: string | null;
          start_month: string;
          status?: string;
          student_id: string;
          total_amount: number;
          updated_at?: string;
          wallet_id: string;
        };
        Update: {
          academic_year?: number;
          auto_authorize?: boolean;
          bursary_id?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          escrow_condition?: string | null;
          id?: string;
          manual_release?: boolean;
          merchant_id?: string | null;
          monthly_amount?: number;
          months?: number;
          notes?: string | null;
          start_month?: string;
          status?: string;
          student_id?: string;
          total_amount?: number;
          updated_at?: string;
          wallet_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_schedules_bursary_id_fkey";
            columns: ["bursary_id"];
            isOneToOne: false;
            referencedRelation: "bursaries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_schedules_merchant_id_fkey";
            columns: ["merchant_id"];
            isOneToOne: false;
            referencedRelation: "pay_merchants";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_schedules_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_schedules_wallet_id_fkey";
            columns: ["wallet_id"];
            isOneToOne: false;
            referencedRelation: "pay_wallets";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_student_bank_accounts: {
        Row: {
          account_holder: string;
          account_number_last4: string;
          account_type: string | null;
          bank_name: string;
          branch_code: string | null;
          created_at: string;
          created_by: string | null;
          failure_reason: string | null;
          hold_reason: string | null;
          id: string;
          status: string;
          student_id: string;
          updated_at: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        Insert: {
          account_holder: string;
          account_number_last4: string;
          account_type?: string | null;
          bank_name: string;
          branch_code?: string | null;
          created_at?: string;
          created_by?: string | null;
          failure_reason?: string | null;
          hold_reason?: string | null;
          id?: string;
          status?: string;
          student_id: string;
          updated_at?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          account_holder?: string;
          account_number_last4?: string;
          account_type?: string | null;
          bank_name?: string;
          branch_code?: string | null;
          created_at?: string;
          created_by?: string | null;
          failure_reason?: string | null;
          hold_reason?: string | null;
          id?: string;
          status?: string;
          student_id?: string;
          updated_at?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pay_student_bank_accounts_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: true;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_student_funding_profiles: {
        Row: {
          academic_year: number;
          accommodation_id: string | null;
          created_at: string;
          created_by: string | null;
          escrow_account_id: string | null;
          faculty: string | null;
          funder_id: string;
          funding_end: string | null;
          funding_programme: string | null;
          funding_start: string | null;
          funding_status: string;
          id: string;
          notes: string | null;
          qualification: string | null;
          residence_status: string;
          student_id: string;
          suspended_at: string | null;
          suspended_by: string | null;
          suspension_reason: string | null;
          university_id: string | null;
          updated_at: string;
          year_of_study: number | null;
        };
        Insert: {
          academic_year: number;
          accommodation_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          escrow_account_id?: string | null;
          faculty?: string | null;
          funder_id: string;
          funding_end?: string | null;
          funding_programme?: string | null;
          funding_start?: string | null;
          funding_status?: string;
          id?: string;
          notes?: string | null;
          qualification?: string | null;
          residence_status?: string;
          student_id: string;
          suspended_at?: string | null;
          suspended_by?: string | null;
          suspension_reason?: string | null;
          university_id?: string | null;
          updated_at?: string;
          year_of_study?: number | null;
        };
        Update: {
          academic_year?: number;
          accommodation_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          escrow_account_id?: string | null;
          faculty?: string | null;
          funder_id?: string;
          funding_end?: string | null;
          funding_programme?: string | null;
          funding_start?: string | null;
          funding_status?: string;
          id?: string;
          notes?: string | null;
          qualification?: string | null;
          residence_status?: string;
          student_id?: string;
          suspended_at?: string | null;
          suspended_by?: string | null;
          suspension_reason?: string | null;
          university_id?: string | null;
          updated_at?: string;
          year_of_study?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "pay_student_funding_profiles_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_student_funding_profiles_escrow_account_id_fkey";
            columns: ["escrow_account_id"];
            isOneToOne: false;
            referencedRelation: "pay_escrow_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_student_funding_profiles_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_student_funding_profiles_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_student_funding_profiles_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_student_ledger_entries: {
        Row: {
          allocation_id: string | null;
          amount: number;
          created_at: string;
          created_by: string | null;
          description: string | null;
          entry_type: string;
          id: string;
          profile_id: string;
          reference: string | null;
          source_id: string | null;
          source_table: string | null;
        };
        Insert: {
          allocation_id?: string | null;
          amount?: number;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          entry_type: string;
          id?: string;
          profile_id: string;
          reference?: string | null;
          source_id?: string | null;
          source_table?: string | null;
        };
        Update: {
          allocation_id?: string | null;
          amount?: number;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          entry_type?: string;
          id?: string;
          profile_id?: string;
          reference?: string | null;
          source_id?: string | null;
          source_table?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pay_student_ledger_entries_allocation_id_fkey";
            columns: ["allocation_id"];
            isOneToOne: false;
            referencedRelation: "pay_funding_allocations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_student_ledger_entries_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "pay_student_funding_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_student_payouts: {
        Row: {
          bank_status: string;
          batch_id: string | null;
          batch_item_id: string | null;
          category: string;
          created_at: string;
          created_by: string | null;
          escrow_account_id: string | null;
          exception_reason: string | null;
          fee_amount: number;
          fee_payer: string;
          fee_rate: number;
          funder_id: string | null;
          gross_amount: number;
          id: string;
          net_amount: number;
          period_month: string;
          reference: string | null;
          released_at: string | null;
          released_by: string | null;
          reserved_at: string | null;
          settled_at: string | null;
          settlement_status: string;
          status: string;
          student_id: string | null;
          university_id: string | null;
          updated_at: string;
        };
        Insert: {
          bank_status?: string;
          batch_id?: string | null;
          batch_item_id?: string | null;
          category: string;
          created_at?: string;
          created_by?: string | null;
          escrow_account_id?: string | null;
          exception_reason?: string | null;
          fee_amount?: number;
          fee_payer?: string;
          fee_rate?: number;
          funder_id?: string | null;
          gross_amount?: number;
          id?: string;
          net_amount?: number;
          period_month: string;
          reference?: string | null;
          released_at?: string | null;
          released_by?: string | null;
          reserved_at?: string | null;
          settled_at?: string | null;
          settlement_status?: string;
          status?: string;
          student_id?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Update: {
          bank_status?: string;
          batch_id?: string | null;
          batch_item_id?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          escrow_account_id?: string | null;
          exception_reason?: string | null;
          fee_amount?: number;
          fee_payer?: string;
          fee_rate?: number;
          funder_id?: string | null;
          gross_amount?: number;
          id?: string;
          net_amount?: number;
          period_month?: string;
          reference?: string | null;
          released_at?: string | null;
          released_by?: string | null;
          reserved_at?: string | null;
          settled_at?: string | null;
          settlement_status?: string;
          status?: string;
          student_id?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_student_payouts_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "pay_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_student_payouts_batch_item_id_fkey";
            columns: ["batch_item_id"];
            isOneToOne: false;
            referencedRelation: "pay_batch_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_student_payouts_escrow_account_id_fkey";
            columns: ["escrow_account_id"];
            isOneToOne: false;
            referencedRelation: "pay_escrow_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_student_payouts_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_student_payouts_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_student_payouts_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_transport_applications: {
        Row: {
          academic_year: number;
          approved_amount: number | null;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_reason: string | null;
          distance_km: number | null;
          funder_id: string | null;
          home_address: string | null;
          id: string;
          reason: string | null;
          requested_amount: number | null;
          status: string;
          student_id: string;
          updated_at: string;
        };
        Insert: {
          academic_year: number;
          approved_amount?: number | null;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          distance_km?: number | null;
          funder_id?: string | null;
          home_address?: string | null;
          id?: string;
          reason?: string | null;
          requested_amount?: number | null;
          status?: string;
          student_id: string;
          updated_at?: string;
        };
        Update: {
          academic_year?: number;
          approved_amount?: number | null;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          distance_km?: number | null;
          funder_id?: string | null;
          home_address?: string | null;
          id?: string;
          reason?: string | null;
          requested_amount?: number | null;
          status?: string;
          student_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_transport_applications_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pay_transport_applications_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_upload_errors: {
        Row: {
          batch_id: string;
          correction: string | null;
          created_at: string;
          field: string | null;
          id: string;
          raw: Json | null;
          reason: string;
          row_number: number;
        };
        Insert: {
          batch_id: string;
          correction?: string | null;
          created_at?: string;
          field?: string | null;
          id?: string;
          raw?: Json | null;
          reason: string;
          row_number: number;
        };
        Update: {
          batch_id?: string;
          correction?: string | null;
          created_at?: string;
          field?: string | null;
          id?: string;
          raw?: Json | null;
          reason?: string;
          row_number?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pay_upload_errors_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "pay_batches";
            referencedColumns: ["id"];
          },
        ];
      };
      pay_wallets: {
        Row: {
          created_at: string;
          id: string;
          monthly_limit: number;
          pin_hash: string | null;
          pin_salt: string | null;
          status: string;
          student_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          monthly_limit?: number;
          pin_hash?: string | null;
          pin_salt?: string | null;
          status?: string;
          student_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          monthly_limit?: number;
          pin_hash?: string | null;
          pin_salt?: string | null;
          status?: string;
          student_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pay_wallets_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: true;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_payouts: {
        Row: {
          accommodation_id: string | null;
          amount_cents: number;
          created_at: string;
          id: string;
          notes: string | null;
          paid_at: string | null;
          payee_name: string | null;
          payment_request_id: string;
          payout_date: string;
          reference: string | null;
          service_provider_id: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          accommodation_id?: string | null;
          amount_cents?: number;
          created_at?: string;
          id?: string;
          notes?: string | null;
          paid_at?: string | null;
          payee_name?: string | null;
          payment_request_id: string;
          payout_date?: string;
          reference?: string | null;
          service_provider_id?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string | null;
          amount_cents?: number;
          created_at?: string;
          id?: string;
          notes?: string | null;
          paid_at?: string | null;
          payee_name?: string | null;
          payment_request_id?: string;
          payout_date?: string;
          reference?: string | null;
          service_provider_id?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_payouts_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_payouts_payment_request_id_fkey";
            columns: ["payment_request_id"];
            isOneToOne: false;
            referencedRelation: "payment_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_payouts_service_provider_id_fkey";
            columns: ["service_provider_id"];
            isOneToOne: false;
            referencedRelation: "service_providers";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_request_documents: {
        Row: {
          created_at: string;
          file_name: string;
          file_path: string;
          id: string;
          kind: string;
          mime_type: string | null;
          payment_request_id: string;
          size_bytes: number | null;
          updated_at: string;
          uploaded_by: string;
        };
        Insert: {
          created_at?: string;
          file_name: string;
          file_path: string;
          id?: string;
          kind?: string;
          mime_type?: string | null;
          payment_request_id: string;
          size_bytes?: number | null;
          updated_at?: string;
          uploaded_by?: string;
        };
        Update: {
          created_at?: string;
          file_name?: string;
          file_path?: string;
          id?: string;
          kind?: string;
          mime_type?: string | null;
          payment_request_id?: string;
          size_bytes?: number | null;
          updated_at?: string;
          uploaded_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_request_documents_payment_request_id_fkey";
            columns: ["payment_request_id"];
            isOneToOne: false;
            referencedRelation: "payment_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_requests: {
        Row: {
          accommodation_id: string | null;
          amount: number;
          approved_at: string | null;
          approver_name: string | null;
          approver_signature: string | null;
          approver_user_id: string | null;
          category: string;
          created_at: string;
          created_by: string;
          decision_notes: string | null;
          description: string | null;
          id: string;
          maintenance_request_id: string | null;
          paid_at: string | null;
          payment_due_date: string | null;
          platform_fee_amount: number | null;
          platform_fee_percent: number | null;
          provider_invoice_id: string | null;
          provider_net_amount: number | null;
          reference: string;
          requested_at: string | null;
          requester_name: string | null;
          requester_role: string | null;
          requester_signature: string | null;
          requester_user_id: string | null;
          service_provider_id: string | null;
          status: string;
          title: string;
          total: number | null;
          updated_at: string;
          vat_amount: number;
        };
        Insert: {
          accommodation_id?: string | null;
          amount?: number;
          approved_at?: string | null;
          approver_name?: string | null;
          approver_signature?: string | null;
          approver_user_id?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string;
          decision_notes?: string | null;
          description?: string | null;
          id?: string;
          maintenance_request_id?: string | null;
          paid_at?: string | null;
          payment_due_date?: string | null;
          platform_fee_amount?: number | null;
          platform_fee_percent?: number | null;
          provider_invoice_id?: string | null;
          provider_net_amount?: number | null;
          reference?: string;
          requested_at?: string | null;
          requester_name?: string | null;
          requester_role?: string | null;
          requester_signature?: string | null;
          requester_user_id?: string | null;
          service_provider_id?: string | null;
          status?: string;
          title: string;
          total?: number | null;
          updated_at?: string;
          vat_amount?: number;
        };
        Update: {
          accommodation_id?: string | null;
          amount?: number;
          approved_at?: string | null;
          approver_name?: string | null;
          approver_signature?: string | null;
          approver_user_id?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string;
          decision_notes?: string | null;
          description?: string | null;
          id?: string;
          maintenance_request_id?: string | null;
          paid_at?: string | null;
          payment_due_date?: string | null;
          platform_fee_amount?: number | null;
          platform_fee_percent?: number | null;
          provider_invoice_id?: string | null;
          provider_net_amount?: number | null;
          reference?: string;
          requested_at?: string | null;
          requester_name?: string | null;
          requester_role?: string | null;
          requester_signature?: string | null;
          requester_user_id?: string | null;
          service_provider_id?: string | null;
          status?: string;
          title?: string;
          total?: number | null;
          updated_at?: string;
          vat_amount?: number;
        };
        Relationships: [
          {
            foreignKeyName: "payment_requests_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_requests_maintenance_request_id_fkey";
            columns: ["maintenance_request_id"];
            isOneToOne: false;
            referencedRelation: "maintenance_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_requests_provider_invoice_id_fkey";
            columns: ["provider_invoice_id"];
            isOneToOne: false;
            referencedRelation: "provider_invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_requests_service_provider_id_fkey";
            columns: ["service_provider_id"];
            isOneToOne: false;
            referencedRelation: "service_providers";
            referencedColumns: ["id"];
          },
        ];
      };
      pdf_report_logs: {
        Row: {
          action: string;
          context: Json;
          created_at: string;
          duration_ms: number | null;
          error_message: string | null;
          id: string;
          item_count: number | null;
          missing_assets: Json;
          missing_photo_count: number | null;
          report_label: string | null;
          report_type: string;
          stage: string | null;
          status: string;
          target_id: string | null;
          target_label: string | null;
          user_agent: string | null;
          user_email: string | null;
          user_id: string | null;
        };
        Insert: {
          action?: string;
          context?: Json;
          created_at?: string;
          duration_ms?: number | null;
          error_message?: string | null;
          id?: string;
          item_count?: number | null;
          missing_assets?: Json;
          missing_photo_count?: number | null;
          report_label?: string | null;
          report_type: string;
          stage?: string | null;
          status?: string;
          target_id?: string | null;
          target_label?: string | null;
          user_agent?: string | null;
          user_email?: string | null;
          user_id?: string | null;
        };
        Update: {
          action?: string;
          context?: Json;
          created_at?: string;
          duration_ms?: number | null;
          error_message?: string | null;
          id?: string;
          item_count?: number | null;
          missing_assets?: Json;
          missing_photo_count?: number | null;
          report_label?: string | null;
          report_type?: string;
          stage?: string | null;
          status?: string;
          target_id?: string | null;
          target_label?: string | null;
          user_agent?: string | null;
          user_email?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      permission_change_alerts: {
        Row: {
          acknowledged_at: string | null;
          acknowledged_by: string | null;
          actor_email: string | null;
          actor_user_id: string | null;
          command_tag: string;
          created_at: string;
          db_user: string | null;
          details: Json;
          id: string;
          is_critical: boolean;
          object_identity: string | null;
          object_type: string | null;
          severity: string;
          summary: string;
        };
        Insert: {
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          actor_email?: string | null;
          actor_user_id?: string | null;
          command_tag: string;
          created_at?: string;
          db_user?: string | null;
          details?: Json;
          id?: string;
          is_critical?: boolean;
          object_identity?: string | null;
          object_type?: string | null;
          severity?: string;
          summary: string;
        };
        Update: {
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          actor_email?: string | null;
          actor_user_id?: string | null;
          command_tag?: string;
          created_at?: string;
          db_user?: string | null;
          details?: Json;
          id?: string;
          is_critical?: boolean;
          object_identity?: string | null;
          object_type?: string | null;
          severity?: string;
          summary?: string;
        };
        Relationships: [];
      };
      photo_captures: {
        Row: {
          accommodation_id: string | null;
          accuracy_m: number | null;
          captured_at: string;
          context: string | null;
          device_id: string;
          device_label: string | null;
          device_time: string | null;
          id: string;
          latitude: number;
          longitude: number;
          maintenance_request_id: string | null;
          user_id: string;
        };
        Insert: {
          accommodation_id?: string | null;
          accuracy_m?: number | null;
          captured_at?: string;
          context?: string | null;
          device_id: string;
          device_label?: string | null;
          device_time?: string | null;
          id?: string;
          latitude: number;
          longitude: number;
          maintenance_request_id?: string | null;
          user_id?: string;
        };
        Update: {
          accommodation_id?: string | null;
          accuracy_m?: number | null;
          captured_at?: string;
          context?: string | null;
          device_id?: string;
          device_label?: string | null;
          device_time?: string | null;
          id?: string;
          latitude?: number;
          longitude?: number;
          maintenance_request_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "photo_captures_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "photo_captures_maintenance_request_id_fkey";
            columns: ["maintenance_request_id"];
            isOneToOne: false;
            referencedRelation: "maintenance_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      placement_charges: {
        Row: {
          accommodation_id: string | null;
          allocation_id: string;
          amount_cents: number;
          batch_id: string | null;
          created_at: string;
          currency: string;
          environment: string;
          id: string;
          paddle_transaction_id: string | null;
          paid_at: string | null;
          provider_user_id: string;
          refund_reason: string | null;
          refunded_at: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          accommodation_id?: string | null;
          allocation_id: string;
          amount_cents?: number;
          batch_id?: string | null;
          created_at?: string;
          currency?: string;
          environment?: string;
          id?: string;
          paddle_transaction_id?: string | null;
          paid_at?: string | null;
          provider_user_id: string;
          refund_reason?: string | null;
          refunded_at?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string | null;
          allocation_id?: string;
          amount_cents?: number;
          batch_id?: string | null;
          created_at?: string;
          currency?: string;
          environment?: string;
          id?: string;
          paddle_transaction_id?: string | null;
          paid_at?: string | null;
          provider_user_id?: string;
          refund_reason?: string | null;
          refunded_at?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "placement_charges_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "placement_charges_allocation_id_fkey";
            columns: ["allocation_id"];
            isOneToOne: true;
            referencedRelation: "allocations";
            referencedColumns: ["id"];
          },
        ];
      };
      platform_pricing: {
        Row: {
          active: boolean;
          amount_cents: number;
          billing_interval: string;
          created_at: string;
          currency: string;
          description: string | null;
          id: string;
          key: string;
          label: string;
          percent_rate: number | null;
          reseller_rate: number;
          tax_inclusive: boolean;
          tax_rate: number;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          amount_cents?: number;
          billing_interval?: string;
          created_at?: string;
          currency?: string;
          description?: string | null;
          id?: string;
          key: string;
          label: string;
          percent_rate?: number | null;
          reseller_rate?: number;
          tax_inclusive?: boolean;
          tax_rate?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          amount_cents?: number;
          billing_interval?: string;
          created_at?: string;
          currency?: string;
          description?: string | null;
          id?: string;
          key?: string;
          label?: string;
          percent_rate?: number | null;
          reseller_rate?: number;
          tax_inclusive?: boolean;
          tax_rate?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      privacy_requests: {
        Row: {
          created_at: string;
          details: string | null;
          handled_by: string | null;
          id: string;
          request_type: string;
          resolution_note: string | null;
          resolved_at: string | null;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          details?: string | null;
          handled_by?: string | null;
          id?: string;
          request_type: string;
          resolution_note?: string | null;
          resolved_at?: string | null;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          details?: string | null;
          handled_by?: string | null;
          id?: string;
          request_type?: string;
          resolution_note?: string | null;
          resolved_at?: string | null;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          default_building_id: string | null;
          email: string | null;
          full_name: string | null;
          id: string;
          onboarded_at: string | null;
          onboarding_prefs: Json;
          organization_name: string | null;
          phone: string | null;
          role_requested: string | null;
          university_id: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          default_building_id?: string | null;
          email?: string | null;
          full_name?: string | null;
          id: string;
          onboarded_at?: string | null;
          onboarding_prefs?: Json;
          organization_name?: string | null;
          phone?: string | null;
          role_requested?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          default_building_id?: string | null;
          email?: string | null;
          full_name?: string | null;
          id?: string;
          onboarded_at?: string | null;
          onboarding_prefs?: Json;
          organization_name?: string | null;
          phone?: string | null;
          role_requested?: string | null;
          university_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_default_building_id_fkey";
            columns: ["default_building_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      progression_assessments: {
        Row: {
          ai_summary: string | null;
          assessed_on: string;
          assignment_submission_pct: number | null;
          attendance_pct: number | null;
          average_mark: number | null;
          completion_probability: number | null;
          created_at: string;
          created_by: string | null;
          credits_attempted: number | null;
          credits_passed: number | null;
          drivers: Json;
          financial_stress_score: number | null;
          housing_stability_score: number | null;
          id: string;
          model: string | null;
          pass_probability: number | null;
          programme_id: string;
          recommended_actions: Json;
          risk_band: string | null;
          support_engagement_score: number | null;
          term: string | null;
          updated_at: string;
          wellbeing_score: number | null;
        };
        Insert: {
          ai_summary?: string | null;
          assessed_on?: string;
          assignment_submission_pct?: number | null;
          attendance_pct?: number | null;
          average_mark?: number | null;
          completion_probability?: number | null;
          created_at?: string;
          created_by?: string | null;
          credits_attempted?: number | null;
          credits_passed?: number | null;
          drivers?: Json;
          financial_stress_score?: number | null;
          housing_stability_score?: number | null;
          id?: string;
          model?: string | null;
          pass_probability?: number | null;
          programme_id: string;
          recommended_actions?: Json;
          risk_band?: string | null;
          support_engagement_score?: number | null;
          term?: string | null;
          updated_at?: string;
          wellbeing_score?: number | null;
        };
        Update: {
          ai_summary?: string | null;
          assessed_on?: string;
          assignment_submission_pct?: number | null;
          attendance_pct?: number | null;
          average_mark?: number | null;
          completion_probability?: number | null;
          created_at?: string;
          created_by?: string | null;
          credits_attempted?: number | null;
          credits_passed?: number | null;
          drivers?: Json;
          financial_stress_score?: number | null;
          housing_stability_score?: number | null;
          id?: string;
          model?: string | null;
          pass_probability?: number | null;
          programme_id?: string;
          recommended_actions?: Json;
          risk_band?: string | null;
          support_engagement_score?: number | null;
          term?: string | null;
          updated_at?: string;
          wellbeing_score?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "progression_assessments_programme_id_fkey";
            columns: ["programme_id"];
            isOneToOne: false;
            referencedRelation: "support_programmes";
            referencedColumns: ["id"];
          },
        ];
      };
      provider_access_revocations: {
        Row: {
          accommodation_id: string;
          accommodation_name: string | null;
          actor_email: string | null;
          actor_user_id: string | null;
          created_at: string;
          id: string;
          previous_owner_label: string | null;
          previous_owner_user_id: string | null;
          reason: string;
        };
        Insert: {
          accommodation_id: string;
          accommodation_name?: string | null;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          previous_owner_label?: string | null;
          previous_owner_user_id?: string | null;
          reason: string;
        };
        Update: {
          accommodation_id?: string;
          accommodation_name?: string | null;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          previous_owner_label?: string | null;
          previous_owner_user_id?: string | null;
          reason?: string;
        };
        Relationships: [
          {
            foreignKeyName: "provider_access_revocations_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      provider_applicant_reviews: {
        Row: {
          academic_year: number;
          accommodation_id: string;
          application_id: string | null;
          created_at: string;
          created_by: string | null;
          decided_at: string | null;
          decided_by: string | null;
          decision: string;
          decision_notes: string | null;
          email: string | null;
          full_name: string | null;
          id: string;
          source: string;
          student_number: string;
          updated_at: string;
        };
        Insert: {
          academic_year?: number;
          accommodation_id: string;
          application_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          decision?: string;
          decision_notes?: string | null;
          email?: string | null;
          full_name?: string | null;
          id?: string;
          source?: string;
          student_number: string;
          updated_at?: string;
        };
        Update: {
          academic_year?: number;
          accommodation_id?: string;
          application_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          decision?: string;
          decision_notes?: string | null;
          email?: string | null;
          full_name?: string | null;
          id?: string;
          source?: string;
          student_number?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "provider_applicant_reviews_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "provider_applicant_reviews_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["id"];
          },
        ];
      };
      provider_applications: {
        Row: {
          accommodation_id: string | null;
          address: string | null;
          agreed_fee_per_student: number | null;
          amenities: string[];
          campus_id: string | null;
          city: string | null;
          company_name: string;
          contact_email: string | null;
          contact_person: string | null;
          contact_phone: string | null;
          created_at: string;
          distance_from_campus_km: number | null;
          id: string;
          monthly_rate_max: number | null;
          monthly_rate_min: number | null;
          notes: string | null;
          property_name: string;
          province: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          reviewer_notes: string | null;
          room_types: string[];
          status: string;
          total_rooms: number | null;
          university_id: string | null;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          accommodation_id?: string | null;
          address?: string | null;
          agreed_fee_per_student?: number | null;
          amenities?: string[];
          campus_id?: string | null;
          city?: string | null;
          company_name: string;
          contact_email?: string | null;
          contact_person?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          distance_from_campus_km?: number | null;
          id?: string;
          monthly_rate_max?: number | null;
          monthly_rate_min?: number | null;
          notes?: string | null;
          property_name: string;
          province?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewer_notes?: string | null;
          room_types?: string[];
          status?: string;
          total_rooms?: number | null;
          university_id?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          accommodation_id?: string | null;
          address?: string | null;
          agreed_fee_per_student?: number | null;
          amenities?: string[];
          campus_id?: string | null;
          city?: string | null;
          company_name?: string;
          contact_email?: string | null;
          contact_person?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          distance_from_campus_km?: number | null;
          id?: string;
          monthly_rate_max?: number | null;
          monthly_rate_min?: number | null;
          notes?: string | null;
          property_name?: string;
          province?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewer_notes?: string | null;
          room_types?: string[];
          status?: string;
          total_rooms?: number | null;
          university_id?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "provider_applications_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "provider_applications_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "provider_applications_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      provider_compliance_documents: {
        Row: {
          accommodation_id: string | null;
          created_at: string;
          doc_type: string;
          expires_on: string | null;
          file_name: string | null;
          file_path: string | null;
          file_size: number | null;
          id: string;
          issued_on: string | null;
          last_reminded_at: string | null;
          mime_type: string | null;
          notes: string | null;
          reference_number: string | null;
          review_reason: string | null;
          review_status: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          title: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          accommodation_id?: string | null;
          created_at?: string;
          doc_type: string;
          expires_on?: string | null;
          file_name?: string | null;
          file_path?: string | null;
          file_size?: number | null;
          id?: string;
          issued_on?: string | null;
          last_reminded_at?: string | null;
          mime_type?: string | null;
          notes?: string | null;
          reference_number?: string | null;
          review_reason?: string | null;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          title?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          accommodation_id?: string | null;
          created_at?: string;
          doc_type?: string;
          expires_on?: string | null;
          file_name?: string | null;
          file_path?: string | null;
          file_size?: number | null;
          id?: string;
          issued_on?: string | null;
          last_reminded_at?: string | null;
          mime_type?: string | null;
          notes?: string | null;
          reference_number?: string | null;
          review_reason?: string | null;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          title?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "provider_compliance_documents_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      provider_document_requirements: {
        Row: {
          created_at: string;
          description: string | null;
          doc_type: string;
          id: string;
          is_required: boolean;
          label: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          doc_type: string;
          id?: string;
          is_required?: boolean;
          label: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          doc_type?: string;
          id?: string;
          is_required?: boolean;
          label?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      provider_invoice_lines: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          invoice_id: string;
          line_total: number;
          quantity: number;
          request_id: string | null;
          sort_order: number;
          unit_amount: number;
        };
        Insert: {
          created_at?: string;
          description: string;
          id?: string;
          invoice_id: string;
          line_total?: number;
          quantity?: number;
          request_id?: string | null;
          sort_order?: number;
          unit_amount?: number;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          invoice_id?: string;
          line_total?: number;
          quantity?: number;
          request_id?: string | null;
          sort_order?: number;
          unit_amount?: number;
        };
        Relationships: [
          {
            foreignKeyName: "provider_invoice_lines_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "provider_invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "provider_invoice_lines_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "maintenance_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      provider_invoices: {
        Row: {
          accommodation_id: string | null;
          amount_paid: number;
          created_at: string;
          created_by: string | null;
          due_date: string;
          id: string;
          issue_date: string;
          notes: string | null;
          provider_id: string;
          reference: string;
          status: string;
          subtotal: number;
          total: number;
          updated_at: string;
          vat_amount: number;
        };
        Insert: {
          accommodation_id?: string | null;
          amount_paid?: number;
          created_at?: string;
          created_by?: string | null;
          due_date?: string;
          id?: string;
          issue_date?: string;
          notes?: string | null;
          provider_id: string;
          reference: string;
          status?: string;
          subtotal?: number;
          total?: number;
          updated_at?: string;
          vat_amount?: number;
        };
        Update: {
          accommodation_id?: string | null;
          amount_paid?: number;
          created_at?: string;
          created_by?: string | null;
          due_date?: string;
          id?: string;
          issue_date?: string;
          notes?: string | null;
          provider_id?: string;
          reference?: string;
          status?: string;
          subtotal?: number;
          total?: number;
          updated_at?: string;
          vat_amount?: number;
        };
        Relationships: [
          {
            foreignKeyName: "provider_invoices_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "provider_invoices_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "service_providers";
            referencedColumns: ["id"];
          },
        ];
      };
      provider_notification_settings: {
        Row: {
          channels: string[];
          created_at: string;
          email_body_template: string | null;
          email_subject_template: string | null;
          id: string;
          owner_user_id: string;
          sender_name: string | null;
          sign_off: string | null;
          updated_at: string;
          whatsapp_body_template: string | null;
        };
        Insert: {
          channels?: string[];
          created_at?: string;
          email_body_template?: string | null;
          email_subject_template?: string | null;
          id?: string;
          owner_user_id: string;
          sender_name?: string | null;
          sign_off?: string | null;
          updated_at?: string;
          whatsapp_body_template?: string | null;
        };
        Update: {
          channels?: string[];
          created_at?: string;
          email_body_template?: string | null;
          email_subject_template?: string | null;
          id?: string;
          owner_user_id?: string;
          sender_name?: string | null;
          sign_off?: string | null;
          updated_at?: string;
          whatsapp_body_template?: string | null;
        };
        Relationships: [];
      };
      provider_payment_plans: {
        Row: {
          accommodation_id: string | null;
          created_at: string;
          id: string;
          monthly_amount_cents: number;
          months: number;
          notes: string | null;
          owner_user_id: string;
          start_month: string;
          status: string;
          total_amount_cents: number;
          updated_at: string;
        };
        Insert: {
          accommodation_id?: string | null;
          created_at?: string;
          id?: string;
          monthly_amount_cents?: number;
          months?: number;
          notes?: string | null;
          owner_user_id?: string;
          start_month?: string;
          status?: string;
          total_amount_cents?: number;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string | null;
          created_at?: string;
          id?: string;
          monthly_amount_cents?: number;
          months?: number;
          notes?: string | null;
          owner_user_id?: string;
          start_month?: string;
          status?: string;
          total_amount_cents?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "provider_payment_plans_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      provider_preferences: {
        Row: {
          accommodation_id: string | null;
          created_at: string;
          id: string;
          notes: string | null;
          owner_user_id: string;
          provider_id: string;
          updated_at: string;
        };
        Insert: {
          accommodation_id?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          owner_user_id?: string;
          provider_id: string;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          owner_user_id?: string;
          provider_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "provider_preferences_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "provider_preferences_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "service_providers";
            referencedColumns: ["id"];
          },
        ];
      };
      provider_self_assessments: {
        Row: {
          accommodation_id: string | null;
          created_at: string;
          id: string;
          items_met: number;
          items_total: number;
          note: string | null;
          responses: Json;
          score_pct: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          accommodation_id?: string | null;
          created_at?: string;
          id?: string;
          items_met?: number;
          items_total?: number;
          note?: string | null;
          responses?: Json;
          score_pct?: number;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          accommodation_id?: string | null;
          created_at?: string;
          id?: string;
          items_met?: number;
          items_total?: number;
          note?: string | null;
          responses?: Json;
          score_pct?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "provider_self_assessments_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      provider_student_ratings: {
        Row: {
          comment: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          maintenance_request_id: string | null;
          provider_id: string;
          rating: number;
          student_id: string | null;
          updated_at: string;
        };
        Insert: {
          comment?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          maintenance_request_id?: string | null;
          provider_id: string;
          rating: number;
          student_id?: string | null;
          updated_at?: string;
        };
        Update: {
          comment?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          maintenance_request_id?: string | null;
          provider_id?: string;
          rating?: number;
          student_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "provider_student_ratings_maintenance_request_id_fkey";
            columns: ["maintenance_request_id"];
            isOneToOne: false;
            referencedRelation: "maintenance_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "provider_student_ratings_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "service_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "provider_student_ratings_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      provider_team_members: {
        Row: {
          accepted_at: string | null;
          access_level: Database["public"]["Enums"]["provider_access_level"];
          created_at: string;
          email: string;
          full_name: string | null;
          id: string;
          invited_by: string | null;
          member_user_id: string | null;
          owner_user_id: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          accepted_at?: string | null;
          access_level?: Database["public"]["Enums"]["provider_access_level"];
          created_at?: string;
          email: string;
          full_name?: string | null;
          id?: string;
          invited_by?: string | null;
          member_user_id?: string | null;
          owner_user_id: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          accepted_at?: string | null;
          access_level?: Database["public"]["Enums"]["provider_access_level"];
          created_at?: string;
          email?: string;
          full_name?: string | null;
          id?: string;
          invited_by?: string | null;
          member_user_id?: string | null;
          owner_user_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      rate_limit_events: {
        Row: {
          actor_user_id: string | null;
          blocked: boolean;
          created_at: string;
          id: string;
          scope: string;
          subject: string | null;
        };
        Insert: {
          actor_user_id?: string | null;
          blocked?: boolean;
          created_at?: string;
          id?: string;
          scope: string;
          subject?: string | null;
        };
        Update: {
          actor_user_id?: string | null;
          blocked?: boolean;
          created_at?: string;
          id?: string;
          scope?: string;
          subject?: string | null;
        };
        Relationships: [];
      };
      reconciliation_flags: {
        Row: {
          accommodation_id: string | null;
          created_at: string;
          expenditure_amount: number;
          id: string;
          income_amount: number;
          ledger_transaction_id: string | null;
          maintenance_request_id: string | null;
          notes: string | null;
          reason: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          scope: string;
          status: string;
          student_id: string | null;
          university_id: string | null;
          updated_at: string;
          variance_amount: number;
        };
        Insert: {
          accommodation_id?: string | null;
          created_at?: string;
          expenditure_amount?: number;
          id?: string;
          income_amount?: number;
          ledger_transaction_id?: string | null;
          maintenance_request_id?: string | null;
          notes?: string | null;
          reason?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          scope: string;
          status?: string;
          student_id?: string | null;
          university_id?: string | null;
          updated_at?: string;
          variance_amount?: number;
        };
        Update: {
          accommodation_id?: string | null;
          created_at?: string;
          expenditure_amount?: number;
          id?: string;
          income_amount?: number;
          ledger_transaction_id?: string | null;
          maintenance_request_id?: string | null;
          notes?: string | null;
          reason?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          scope?: string;
          status?: string;
          student_id?: string | null;
          university_id?: string | null;
          updated_at?: string;
          variance_amount?: number;
        };
        Relationships: [
          {
            foreignKeyName: "reconciliation_flags_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reconciliation_flags_ledger_transaction_id_fkey";
            columns: ["ledger_transaction_id"];
            isOneToOne: false;
            referencedRelation: "ledger_transactions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reconciliation_flags_maintenance_request_id_fkey";
            columns: ["maintenance_request_id"];
            isOneToOne: false;
            referencedRelation: "maintenance_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reconciliation_flags_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reconciliation_flags_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      referral_clicks: {
        Row: {
          code: string;
          created_at: string;
          id: string;
          target: string | null;
        };
        Insert: {
          code: string;
          created_at?: string;
          id?: string;
          target?: string | null;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: string;
          target?: string | null;
        };
        Relationships: [];
      };
      rent_payments: {
        Row: {
          amount: number;
          created_at: string;
          currency: string;
          environment: string | null;
          id: string;
          invoice_id: string;
          paddle_transaction_id: string | null;
          payer_user_id: string | null;
          status: string;
          student_id: string;
          updated_at: string;
        };
        Insert: {
          amount: number;
          created_at?: string;
          currency?: string;
          environment?: string | null;
          id?: string;
          invoice_id: string;
          paddle_transaction_id?: string | null;
          payer_user_id?: string | null;
          status?: string;
          student_id: string;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          currency?: string;
          environment?: string | null;
          id?: string;
          invoice_id?: string;
          paddle_transaction_id?: string | null;
          payer_user_id?: string | null;
          status?: string;
          student_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "rent_payments_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "rent_payments_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      reseller_commission_events: {
        Row: {
          actor_id: string | null;
          commission_id: string;
          created_at: string;
          from_status: string | null;
          id: string;
          note: string | null;
          to_status: string;
        };
        Insert: {
          actor_id?: string | null;
          commission_id: string;
          created_at?: string;
          from_status?: string | null;
          id?: string;
          note?: string | null;
          to_status: string;
        };
        Update: {
          actor_id?: string | null;
          commission_id?: string;
          created_at?: string;
          from_status?: string | null;
          id?: string;
          note?: string | null;
          to_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reseller_commission_events_commission_id_fkey";
            columns: ["commission_id"];
            isOneToOne: false;
            referencedRelation: "reseller_commissions";
            referencedColumns: ["id"];
          },
        ];
      };
      reseller_commissions: {
        Row: {
          accommodation_id: string | null;
          allocation_id: string | null;
          amount_cents: number;
          created_at: string;
          currency: string;
          eligible_at: string | null;
          gross_cents: number;
          id: string;
          kind: string;
          note: string | null;
          paid_at: string | null;
          payout_batch_id: string | null;
          period_start: string | null;
          placement_charge_id: string | null;
          provider_application_id: string | null;
          rate: number;
          referral_id: string | null;
          reseller_id: string;
          self_assessment_purchase_id: string | null;
          status: string;
          student_id: string | null;
          subscription_id: string | null;
          updated_at: string;
        };
        Insert: {
          accommodation_id?: string | null;
          allocation_id?: string | null;
          amount_cents?: number;
          created_at?: string;
          currency?: string;
          eligible_at?: string | null;
          gross_cents?: number;
          id?: string;
          kind?: string;
          note?: string | null;
          paid_at?: string | null;
          payout_batch_id?: string | null;
          period_start?: string | null;
          placement_charge_id?: string | null;
          provider_application_id?: string | null;
          rate?: number;
          referral_id?: string | null;
          reseller_id: string;
          self_assessment_purchase_id?: string | null;
          status?: string;
          student_id?: string | null;
          subscription_id?: string | null;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string | null;
          allocation_id?: string | null;
          amount_cents?: number;
          created_at?: string;
          currency?: string;
          eligible_at?: string | null;
          gross_cents?: number;
          id?: string;
          kind?: string;
          note?: string | null;
          paid_at?: string | null;
          payout_batch_id?: string | null;
          period_start?: string | null;
          placement_charge_id?: string | null;
          provider_application_id?: string | null;
          rate?: number;
          referral_id?: string | null;
          reseller_id?: string;
          self_assessment_purchase_id?: string | null;
          status?: string;
          student_id?: string | null;
          subscription_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reseller_commissions_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_commissions_allocation_id_fkey";
            columns: ["allocation_id"];
            isOneToOne: false;
            referencedRelation: "allocations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_commissions_payout_batch_id_fkey";
            columns: ["payout_batch_id"];
            isOneToOne: false;
            referencedRelation: "reseller_payout_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_commissions_placement_charge_id_fkey";
            columns: ["placement_charge_id"];
            isOneToOne: true;
            referencedRelation: "placement_charges";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_commissions_provider_application_id_fkey";
            columns: ["provider_application_id"];
            isOneToOne: false;
            referencedRelation: "provider_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_commissions_referral_id_fkey";
            columns: ["referral_id"];
            isOneToOne: false;
            referencedRelation: "reseller_referrals";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_commissions_reseller_id_fkey";
            columns: ["reseller_id"];
            isOneToOne: false;
            referencedRelation: "resellers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_commissions_self_assessment_purchase_id_fkey";
            columns: ["self_assessment_purchase_id"];
            isOneToOne: false;
            referencedRelation: "self_assessment_purchases";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_commissions_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_commissions_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      reseller_payout_batches: {
        Row: {
          created_at: string;
          created_by: string | null;
          currency: string;
          entry_count: number;
          failure_reason: string | null;
          id: string;
          payment_date: string | null;
          payment_method: string | null;
          payment_note: string | null;
          payment_reference: string | null;
          period_end: string;
          period_start: string;
          processed_at: string | null;
          reference: string;
          status: string;
          total_cents: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          entry_count?: number;
          failure_reason?: string | null;
          id?: string;
          payment_date?: string | null;
          payment_method?: string | null;
          payment_note?: string | null;
          payment_reference?: string | null;
          period_end: string;
          period_start: string;
          processed_at?: string | null;
          reference: string;
          status?: string;
          total_cents?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          entry_count?: number;
          failure_reason?: string | null;
          id?: string;
          payment_date?: string | null;
          payment_method?: string | null;
          payment_note?: string | null;
          payment_reference?: string | null;
          period_end?: string;
          period_start?: string;
          processed_at?: string | null;
          reference?: string;
          status?: string;
          total_cents?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      reseller_referrals: {
        Row: {
          accommodation_id: string | null;
          company_name: string;
          contact_email: string | null;
          contact_person: string | null;
          contact_phone: string | null;
          created_at: string;
          id: string;
          notes: string | null;
          property_name: string | null;
          provider_application_id: string | null;
          provider_user_id: string | null;
          reseller_id: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          accommodation_id?: string | null;
          company_name: string;
          contact_email?: string | null;
          contact_person?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          property_name?: string | null;
          provider_application_id?: string | null;
          provider_user_id?: string | null;
          reseller_id: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string | null;
          company_name?: string;
          contact_email?: string | null;
          contact_person?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          property_name?: string | null;
          provider_application_id?: string | null;
          provider_user_id?: string | null;
          reseller_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reseller_referrals_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: true;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_referrals_provider_application_id_fkey";
            columns: ["provider_application_id"];
            isOneToOne: false;
            referencedRelation: "provider_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_referrals_reseller_id_fkey";
            columns: ["reseller_id"];
            isOneToOne: false;
            referencedRelation: "resellers";
            referencedColumns: ["id"];
          },
        ];
      };
      resellers: {
        Row: {
          code: string | null;
          commission_rate: number;
          company: string | null;
          created_at: string;
          email: string | null;
          full_name: string;
          id: string;
          phone: string | null;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          code?: string | null;
          commission_rate?: number;
          company?: string | null;
          created_at?: string;
          email?: string | null;
          full_name: string;
          id?: string;
          phone?: string | null;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          code?: string | null;
          commission_rate?: number;
          company?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id?: string;
          phone?: string | null;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      residence_reps: {
        Row: {
          accommodation_id: string;
          active: boolean;
          appointed_by: string | null;
          created_at: string;
          email: string | null;
          full_name: string;
          id: string;
          phone: string | null;
          student_id: string | null;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          accommodation_id: string;
          active?: boolean;
          appointed_by?: string | null;
          created_at?: string;
          email?: string | null;
          full_name: string;
          id?: string;
          phone?: string | null;
          student_id?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          accommodation_id?: string;
          active?: boolean;
          appointed_by?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id?: string;
          phone?: string | null;
          student_id?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "residence_reps_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "residence_reps_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      resident_messages: {
        Row: {
          accommodation_id: string;
          audience: string;
          body: string;
          created_at: string;
          id: string;
          recipient_count: number;
          sender_user_id: string | null;
          student_id: string | null;
          subject: string;
          updated_at: string;
        };
        Insert: {
          accommodation_id: string;
          audience?: string;
          body: string;
          created_at?: string;
          id?: string;
          recipient_count?: number;
          sender_user_id?: string | null;
          student_id?: string | null;
          subject: string;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string;
          audience?: string;
          body?: string;
          created_at?: string;
          id?: string;
          recipient_count?: number;
          sender_user_id?: string | null;
          student_id?: string | null;
          subject?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "resident_messages_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_messages_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      room_asset_templates: {
        Row: {
          accommodation_id: string | null;
          created_at: string;
          id: string;
          is_default: boolean;
          item_name: string;
          required: boolean;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          accommodation_id?: string | null;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          item_name: string;
          required?: boolean;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string | null;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          item_name?: string;
          required?: boolean;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "room_asset_templates_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      room_assets: {
        Row: {
          bed_label: string | null;
          created_at: string;
          id: string;
          name: string;
          quantity: number;
          room_id: string;
        };
        Insert: {
          bed_label?: string | null;
          created_at?: string;
          id?: string;
          name: string;
          quantity?: number;
          room_id: string;
        };
        Update: {
          bed_label?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
          quantity?: number;
          room_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "room_assets_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      room_tidiness_notes: {
        Row: {
          accommodation_id: string;
          created_at: string;
          id: string;
          note: string;
          noted_by: string | null;
          noted_by_name: string | null;
          photo_paths: string[];
          resolved_at: string | null;
          room_id: string;
          status: string;
          student_ack_at: string | null;
          student_id: string;
          student_reply: string | null;
        };
        Insert: {
          accommodation_id: string;
          created_at?: string;
          id?: string;
          note: string;
          noted_by?: string | null;
          noted_by_name?: string | null;
          photo_paths?: string[];
          resolved_at?: string | null;
          room_id: string;
          status?: string;
          student_ack_at?: string | null;
          student_id: string;
          student_reply?: string | null;
        };
        Update: {
          accommodation_id?: string;
          created_at?: string;
          id?: string;
          note?: string;
          noted_by?: string | null;
          noted_by_name?: string | null;
          photo_paths?: string[];
          resolved_at?: string | null;
          room_id?: string;
          status?: string;
          student_ack_at?: string | null;
          student_id?: string;
          student_reply?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "room_tidiness_notes_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "room_tidiness_notes_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "room_tidiness_notes_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      rooms: {
        Row: {
          accommodation_id: string;
          capacity: number;
          created_at: string;
          id: string;
          is_available: boolean;
          monthly_rate: number;
          room_number: string;
          room_type: Database["public"]["Enums"]["room_type"];
          updated_at: string;
        };
        Insert: {
          accommodation_id: string;
          capacity?: number;
          created_at?: string;
          id?: string;
          is_available?: boolean;
          monthly_rate?: number;
          room_number: string;
          room_type?: Database["public"]["Enums"]["room_type"];
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string;
          capacity?: number;
          created_at?: string;
          id?: string;
          is_available?: boolean;
          monthly_rate?: number;
          room_number?: string;
          room_type?: Database["public"]["Enums"]["room_type"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "rooms_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      security_alert_events: {
        Row: {
          actor: string;
          alert_id: string;
          created_at: string;
          detail: string | null;
          event: string;
          id: string;
        };
        Insert: {
          actor: string;
          alert_id: string;
          created_at?: string;
          detail?: string | null;
          event: string;
          id?: string;
        };
        Update: {
          actor?: string;
          alert_id?: string;
          created_at?: string;
          detail?: string | null;
          event?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "security_alert_events_alert_id_fkey";
            columns: ["alert_id"];
            isOneToOne: false;
            referencedRelation: "security_alerts";
            referencedColumns: ["id"];
          },
        ];
      };
      security_alerts: {
        Row: {
          accommodation_id: string;
          acknowledged_at: string | null;
          acknowledged_by: string | null;
          acknowledged_by_name: string | null;
          alert_type: string;
          company_accepted_at: string | null;
          company_eta_minutes: number | null;
          company_notified_at: string | null;
          company_notified_count: number;
          company_on_scene_at: string | null;
          company_responder_name: string | null;
          company_status: string;
          created_at: string;
          id: string;
          latitude: number | null;
          location_accuracy_m: number | null;
          longitude: number | null;
          message: string | null;
          resolution_note: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          room_id: string | null;
          security_company_id: string | null;
          status: string;
          student_id: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          accommodation_id: string;
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          acknowledged_by_name?: string | null;
          alert_type?: string;
          company_accepted_at?: string | null;
          company_eta_minutes?: number | null;
          company_notified_at?: string | null;
          company_notified_count?: number;
          company_on_scene_at?: string | null;
          company_responder_name?: string | null;
          company_status?: string;
          created_at?: string;
          id?: string;
          latitude?: number | null;
          location_accuracy_m?: number | null;
          longitude?: number | null;
          message?: string | null;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          room_id?: string | null;
          security_company_id?: string | null;
          status?: string;
          student_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          accommodation_id?: string;
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          acknowledged_by_name?: string | null;
          alert_type?: string;
          company_accepted_at?: string | null;
          company_eta_minutes?: number | null;
          company_notified_at?: string | null;
          company_notified_count?: number;
          company_on_scene_at?: string | null;
          company_responder_name?: string | null;
          company_status?: string;
          created_at?: string;
          id?: string;
          latitude?: number | null;
          location_accuracy_m?: number | null;
          longitude?: number | null;
          message?: string | null;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          room_id?: string | null;
          security_company_id?: string | null;
          status?: string;
          student_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "security_alerts_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "security_alerts_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "security_alerts_security_company_id_fkey";
            columns: ["security_company_id"];
            isOneToOne: false;
            referencedRelation: "security_companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "security_alerts_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      security_audit_log: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_id: string | null;
          category: string;
          created_at: string;
          detail: Json;
          id: string;
          ip: string | null;
          occurred_at: string;
          outcome: string;
          subject: string | null;
          user_agent: string | null;
        };
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_id?: string | null;
          category: string;
          created_at?: string;
          detail?: Json;
          id?: string;
          ip?: string | null;
          occurred_at?: string;
          outcome?: string;
          subject?: string | null;
          user_agent?: string | null;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_id?: string | null;
          category?: string;
          created_at?: string;
          detail?: Json;
          id?: string;
          ip?: string | null;
          occurred_at?: string;
          outcome?: string;
          subject?: string | null;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      security_companies: {
        Row: {
          control_room_phone: string | null;
          created_at: string;
          created_by: string | null;
          email: string | null;
          id: string;
          name: string;
          psira_number: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          control_room_phone?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          name: string;
          psira_number?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          control_room_phone?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          name?: string;
          psira_number?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      security_company_members: {
        Row: {
          company_id: string;
          created_at: string;
          created_by: string | null;
          email: string | null;
          full_name: string | null;
          id: string;
          user_id: string;
        };
        Insert: {
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          full_name?: string | null;
          id?: string;
          user_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          full_name?: string | null;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "security_company_members_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "security_companies";
            referencedColumns: ["id"];
          },
        ];
      };
      self_assessment_purchases: {
        Row: {
          amount_cents: number | null;
          consumed_at: string | null;
          created_at: string;
          currency: string | null;
          environment: string;
          flagged: boolean;
          id: string;
          paddle_customer_id: string | null;
          paddle_transaction_id: string;
          price_id: string;
          product_id: string | null;
          refund_reason: string | null;
          refunded_at: string | null;
          refunded_cents: number | null;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          amount_cents?: number | null;
          consumed_at?: string | null;
          created_at?: string;
          currency?: string | null;
          environment?: string;
          flagged?: boolean;
          id?: string;
          paddle_customer_id?: string | null;
          paddle_transaction_id: string;
          price_id: string;
          product_id?: string | null;
          refund_reason?: string | null;
          refunded_at?: string | null;
          refunded_cents?: number | null;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          amount_cents?: number | null;
          consumed_at?: string | null;
          created_at?: string;
          currency?: string | null;
          environment?: string;
          flagged?: boolean;
          id?: string;
          paddle_customer_id?: string | null;
          paddle_transaction_id?: string;
          price_id?: string;
          product_id?: string | null;
          refund_reason?: string | null;
          refunded_at?: string | null;
          refunded_cents?: number | null;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      service_providers: {
        Row: {
          about: string | null;
          accepts_new_jobs: boolean;
          account_user_id: string | null;
          contact_person: string | null;
          created_at: string;
          email: string | null;
          hourly_rate: number | null;
          id: string;
          is_active: boolean;
          is_directory_listed: boolean;
          is_on_retainer: boolean;
          name: string;
          owner_user_id: string | null;
          phone: string | null;
          registered_at: string | null;
          registration_status: string;
          retainer_monthly_amount: number | null;
          retainer_request_notes: string | null;
          retainer_request_status: string;
          retainer_requested: boolean;
          retainer_requested_amount: number | null;
          retainer_requested_at: string | null;
          service_areas: string | null;
          trade: string | null;
          updated_at: string;
        };
        Insert: {
          about?: string | null;
          accepts_new_jobs?: boolean;
          account_user_id?: string | null;
          contact_person?: string | null;
          created_at?: string;
          email?: string | null;
          hourly_rate?: number | null;
          id?: string;
          is_active?: boolean;
          is_directory_listed?: boolean;
          is_on_retainer?: boolean;
          name: string;
          owner_user_id?: string | null;
          phone?: string | null;
          registered_at?: string | null;
          registration_status?: string;
          retainer_monthly_amount?: number | null;
          retainer_request_notes?: string | null;
          retainer_request_status?: string;
          retainer_requested?: boolean;
          retainer_requested_amount?: number | null;
          retainer_requested_at?: string | null;
          service_areas?: string | null;
          trade?: string | null;
          updated_at?: string;
        };
        Update: {
          about?: string | null;
          accepts_new_jobs?: boolean;
          account_user_id?: string | null;
          contact_person?: string | null;
          created_at?: string;
          email?: string | null;
          hourly_rate?: number | null;
          id?: string;
          is_active?: boolean;
          is_directory_listed?: boolean;
          is_on_retainer?: boolean;
          name?: string;
          owner_user_id?: string | null;
          phone?: string | null;
          registered_at?: string | null;
          registration_status?: string;
          retainer_monthly_amount?: number | null;
          retainer_request_notes?: string | null;
          retainer_request_status?: string;
          retainer_requested?: boolean;
          retainer_requested_amount?: number | null;
          retainer_requested_at?: string | null;
          service_areas?: string | null;
          trade?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      staff_university_assignments: {
        Row: {
          assigned_by: string | null;
          created_at: string;
          departments: string[];
          university_id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          assigned_by?: string | null;
          created_at?: string;
          departments?: string[];
          university_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          assigned_by?: string | null;
          created_at?: string;
          departments?: string[];
          university_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "staff_university_assignments_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      student_id_documents: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          document_type: string;
          file_name: string;
          id: string;
          mime_type: string;
          retain_until: string;
          size_bytes: number;
          storage_path: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          document_type?: string;
          file_name: string;
          id?: string;
          mime_type: string;
          retain_until?: string;
          size_bytes: number;
          storage_path: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          document_type?: string;
          file_name?: string;
          id?: string;
          mime_type?: string;
          retain_until?: string;
          size_bytes?: number;
          storage_path?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      student_link_settings: {
        Row: {
          id: boolean;
          self_link_enabled: boolean;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          id?: boolean;
          self_link_enabled?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: boolean;
          self_link_enabled?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      student_profiles: {
        Row: {
          assistance_types: string[];
          bio: string | null;
          campus_id: string | null;
          career_interests: string[];
          created_at: string;
          cv_parsed_at: string | null;
          cv_text: string | null;
          cv_url: string | null;
          discipline_choices: string[];
          expected_graduation_year: number | null;
          field_of_study: string | null;
          full_name: string | null;
          graduated: boolean;
          id: string;
          linkedin_url: string | null;
          phone: string | null;
          province: string | null;
          qualification: string | null;
          skills: string[];
          sms_opt_in: boolean;
          student_type: string;
          university_id: string | null;
          updated_at: string;
          user_id: string;
          whatsapp_opt_in: boolean;
          year_of_study: number | null;
        };
        Insert: {
          assistance_types?: string[];
          bio?: string | null;
          campus_id?: string | null;
          career_interests?: string[];
          created_at?: string;
          cv_parsed_at?: string | null;
          cv_text?: string | null;
          cv_url?: string | null;
          discipline_choices?: string[];
          expected_graduation_year?: number | null;
          field_of_study?: string | null;
          full_name?: string | null;
          graduated?: boolean;
          id?: string;
          linkedin_url?: string | null;
          phone?: string | null;
          province?: string | null;
          qualification?: string | null;
          skills?: string[];
          sms_opt_in?: boolean;
          student_type?: string;
          university_id?: string | null;
          updated_at?: string;
          user_id: string;
          whatsapp_opt_in?: boolean;
          year_of_study?: number | null;
        };
        Update: {
          assistance_types?: string[];
          bio?: string | null;
          campus_id?: string | null;
          career_interests?: string[];
          created_at?: string;
          cv_parsed_at?: string | null;
          cv_text?: string | null;
          cv_url?: string | null;
          discipline_choices?: string[];
          expected_graduation_year?: number | null;
          field_of_study?: string | null;
          full_name?: string | null;
          graduated?: boolean;
          id?: string;
          linkedin_url?: string | null;
          phone?: string | null;
          province?: string | null;
          qualification?: string | null;
          skills?: string[];
          sms_opt_in?: boolean;
          student_type?: string;
          university_id?: string | null;
          updated_at?: string;
          user_id?: string;
          whatsapp_opt_in?: boolean;
          year_of_study?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "student_profiles_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "student_profiles_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      student_signed_leases: {
        Row: {
          accommodation_id: string;
          created_at: string;
          file_name: string | null;
          file_path: string;
          id: string;
          lease_document_id: string | null;
          note: string | null;
          student_id: string;
          updated_at: string;
          uploaded_by: string;
        };
        Insert: {
          accommodation_id: string;
          created_at?: string;
          file_name?: string | null;
          file_path: string;
          id?: string;
          lease_document_id?: string | null;
          note?: string | null;
          student_id: string;
          updated_at?: string;
          uploaded_by?: string;
        };
        Update: {
          accommodation_id?: string;
          created_at?: string;
          file_name?: string | null;
          file_path?: string;
          id?: string;
          lease_document_id?: string | null;
          note?: string | null;
          student_id?: string;
          updated_at?: string;
          uploaded_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "student_signed_leases_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "student_signed_leases_lease_document_id_fkey";
            columns: ["lease_document_id"];
            isOneToOne: false;
            referencedRelation: "lease_documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "student_signed_leases_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      students: {
        Row: {
          campus_id: string | null;
          course: string | null;
          created_at: string;
          created_by: string | null;
          email: string | null;
          first_name: string;
          id: string;
          id_number: string | null;
          last_name: string;
          nsfas_reference: string | null;
          phone: string | null;
          student_number: string | null;
          updated_at: string;
          user_id: string | null;
          year_of_study: number | null;
        };
        Insert: {
          campus_id?: string | null;
          course?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          first_name: string;
          id?: string;
          id_number?: string | null;
          last_name: string;
          nsfas_reference?: string | null;
          phone?: string | null;
          student_number?: string | null;
          updated_at?: string;
          user_id?: string | null;
          year_of_study?: number | null;
        };
        Update: {
          campus_id?: string | null;
          course?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          first_name?: string;
          id?: string;
          id_number?: string | null;
          last_name?: string;
          nsfas_reference?: string | null;
          phone?: string | null;
          student_number?: string | null;
          updated_at?: string;
          user_id?: string | null;
          year_of_study?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "students_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
        ];
      };
      study_plans: {
        Row: {
          availability: Json;
          created_at: string;
          deadlines: Json;
          exams: Json;
          id: string;
          notes: string | null;
          plan: Json;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          availability?: Json;
          created_at?: string;
          deadlines?: Json;
          exams?: Json;
          id?: string;
          notes?: string | null;
          plan?: Json;
          title: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          availability?: Json;
          created_at?: string;
          deadlines?: Json;
          exams?: Json;
          id?: string;
          notes?: string | null;
          plan?: Json;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean | null;
          created_at: string;
          current_period_end: string | null;
          current_period_start: string | null;
          environment: string;
          id: string;
          paddle_customer_id: string;
          paddle_subscription_id: string;
          price_id: string;
          product_id: string;
          quantity: number;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          cancel_at_period_end?: boolean | null;
          created_at?: string;
          current_period_end?: string | null;
          current_period_start?: string | null;
          environment?: string;
          id?: string;
          paddle_customer_id: string;
          paddle_subscription_id: string;
          price_id: string;
          product_id: string;
          quantity?: number;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          cancel_at_period_end?: boolean | null;
          created_at?: string;
          current_period_end?: string | null;
          current_period_start?: string | null;
          environment?: string;
          id?: string;
          paddle_customer_id?: string;
          paddle_subscription_id?: string;
          price_id?: string;
          product_id?: string;
          quantity?: number;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      support_interventions: {
        Row: {
          assessment_id: string | null;
          category: string;
          created_at: string;
          detail: string | null;
          due_date: string | null;
          id: string;
          outcome: string | null;
          owner: string | null;
          programme_id: string;
          status: string;
          title: string;
          updated_at: string;
        };
        Insert: {
          assessment_id?: string | null;
          category?: string;
          created_at?: string;
          detail?: string | null;
          due_date?: string | null;
          id?: string;
          outcome?: string | null;
          owner?: string | null;
          programme_id: string;
          status?: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          assessment_id?: string | null;
          category?: string;
          created_at?: string;
          detail?: string | null;
          due_date?: string | null;
          id?: string;
          outcome?: string | null;
          owner?: string | null;
          programme_id?: string;
          status?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_interventions_assessment_id_fkey";
            columns: ["assessment_id"];
            isOneToOne: false;
            referencedRelation: "progression_assessments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_interventions_programme_id_fkey";
            columns: ["programme_id"];
            isOneToOne: false;
            referencedRelation: "support_programmes";
            referencedColumns: ["id"];
          },
        ];
      };
      support_programmes: {
        Row: {
          academic_year: number;
          bursary_id: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          notes: string | null;
          online_visits_required: number;
          physical_visits_required: number;
          qualification: string | null;
          status: string;
          student_id: string;
          support_officer: string | null;
          updated_at: string;
          year_of_study: number | null;
        };
        Insert: {
          academic_year?: number;
          bursary_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          notes?: string | null;
          online_visits_required?: number;
          physical_visits_required?: number;
          qualification?: string | null;
          status?: string;
          student_id: string;
          support_officer?: string | null;
          updated_at?: string;
          year_of_study?: number | null;
        };
        Update: {
          academic_year?: number;
          bursary_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          notes?: string | null;
          online_visits_required?: number;
          physical_visits_required?: number;
          qualification?: string | null;
          status?: string;
          student_id?: string;
          support_officer?: string | null;
          updated_at?: string;
          year_of_study?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "support_programmes_bursary_id_fkey";
            columns: ["bursary_id"];
            isOneToOne: false;
            referencedRelation: "bursaries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_programmes_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      support_visits: {
        Row: {
          academic_rating: number | null;
          actions: string | null;
          attended: boolean | null;
          completed_at: string | null;
          concerns: string | null;
          created_at: string;
          financial_rating: number | null;
          id: string;
          location: string | null;
          mode: string;
          officer: string | null;
          programme_id: string;
          quarter: number;
          scheduled_for: string | null;
          status: string;
          updated_at: string;
          wellbeing_rating: number | null;
        };
        Insert: {
          academic_rating?: number | null;
          actions?: string | null;
          attended?: boolean | null;
          completed_at?: string | null;
          concerns?: string | null;
          created_at?: string;
          financial_rating?: number | null;
          id?: string;
          location?: string | null;
          mode?: string;
          officer?: string | null;
          programme_id: string;
          quarter: number;
          scheduled_for?: string | null;
          status?: string;
          updated_at?: string;
          wellbeing_rating?: number | null;
        };
        Update: {
          academic_rating?: number | null;
          actions?: string | null;
          attended?: boolean | null;
          completed_at?: string | null;
          concerns?: string | null;
          created_at?: string;
          financial_rating?: number | null;
          id?: string;
          location?: string | null;
          mode?: string;
          officer?: string | null;
          programme_id?: string;
          quarter?: number;
          scheduled_for?: string | null;
          status?: string;
          updated_at?: string;
          wellbeing_rating?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "support_visits_programme_id_fkey";
            columns: ["programme_id"];
            isOneToOne: false;
            referencedRelation: "support_programmes";
            referencedColumns: ["id"];
          },
        ];
      };
      suspicious_request_alerts: {
        Row: {
          acknowledged_at: string | null;
          acknowledged_by: string | null;
          actor_email: string | null;
          actor_roles: string[];
          actor_user_id: string | null;
          created_at: string;
          details: Json;
          error_code: string | null;
          error_message: string | null;
          event_type: string;
          id: string;
          last_seen_at: string;
          path: string | null;
          request_count: number;
          severity: string;
          surface: string;
          updated_at: string;
        };
        Insert: {
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          actor_email?: string | null;
          actor_roles?: string[];
          actor_user_id?: string | null;
          created_at?: string;
          details?: Json;
          error_code?: string | null;
          error_message?: string | null;
          event_type: string;
          id?: string;
          last_seen_at?: string;
          path?: string | null;
          request_count?: number;
          severity?: string;
          surface: string;
          updated_at?: string;
        };
        Update: {
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          actor_email?: string | null;
          actor_roles?: string[];
          actor_user_id?: string | null;
          created_at?: string;
          details?: Json;
          error_code?: string | null;
          error_message?: string | null;
          event_type?: string;
          id?: string;
          last_seen_at?: string;
          path?: string | null;
          request_count?: number;
          severity?: string;
          surface?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      thrive_alert_audit: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_id: string | null;
          alert_id: string;
          created_at: string;
          id: string;
          new_advisor: string | null;
          new_assigned_to: string | null;
          previous_advisor: string | null;
          previous_assigned_to: string | null;
          reason: string | null;
        };
        Insert: {
          action?: string;
          actor_email?: string | null;
          actor_id?: string | null;
          alert_id: string;
          created_at?: string;
          id?: string;
          new_advisor?: string | null;
          new_assigned_to?: string | null;
          previous_advisor?: string | null;
          previous_assigned_to?: string | null;
          reason?: string | null;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_id?: string | null;
          alert_id?: string;
          created_at?: string;
          id?: string;
          new_advisor?: string | null;
          new_assigned_to?: string | null;
          previous_advisor?: string | null;
          previous_assigned_to?: string | null;
          reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "thrive_alert_audit_alert_id_fkey";
            columns: ["alert_id"];
            isOneToOne: false;
            referencedRelation: "thrive_risk_alerts";
            referencedColumns: ["id"];
          },
        ];
      };
      thrive_alert_followups: {
        Row: {
          action_type: string;
          alert_id: string;
          created_at: string;
          created_by: string | null;
          evidence_url: string | null;
          id: string;
          next_step: string | null;
          occurred_on: string;
          student_present: boolean;
          summary: string;
          updated_at: string;
        };
        Insert: {
          action_type: string;
          alert_id: string;
          created_at?: string;
          created_by?: string | null;
          evidence_url?: string | null;
          id?: string;
          next_step?: string | null;
          occurred_on?: string;
          student_present?: boolean;
          summary: string;
          updated_at?: string;
        };
        Update: {
          action_type?: string;
          alert_id?: string;
          created_at?: string;
          created_by?: string | null;
          evidence_url?: string | null;
          id?: string;
          next_step?: string | null;
          occurred_on?: string;
          student_present?: boolean;
          summary?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "thrive_alert_followups_alert_id_fkey";
            columns: ["alert_id"];
            isOneToOne: false;
            referencedRelation: "thrive_risk_alerts";
            referencedColumns: ["id"];
          },
        ];
      };
      thrive_alert_notifications: {
        Row: {
          alert_id: string;
          channels_sent: number;
          created_at: string;
          detail: string | null;
          event_type: string;
          id: string;
          recipients: number;
          updated_at: string;
        };
        Insert: {
          alert_id: string;
          channels_sent?: number;
          created_at?: string;
          detail?: string | null;
          event_type: string;
          id?: string;
          recipients?: number;
          updated_at?: string;
        };
        Update: {
          alert_id?: string;
          channels_sent?: number;
          created_at?: string;
          detail?: string | null;
          event_type?: string;
          id?: string;
          recipients?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "thrive_alert_notifications_alert_id_fkey";
            columns: ["alert_id"];
            isOneToOne: false;
            referencedRelation: "thrive_risk_alerts";
            referencedColumns: ["id"];
          },
        ];
      };
      thrive_escalation_settings: {
        Row: {
          created_at: string;
          enabled: boolean;
          escalate_after_days: number;
          escalation_emails: string[];
          escalation_phones: string[];
          id: string;
          notify_student: boolean;
          reminder_lead_days: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string;
          enabled?: boolean;
          escalate_after_days?: number;
          escalation_emails?: string[];
          escalation_phones?: string[];
          id?: string;
          notify_student?: boolean;
          reminder_lead_days?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          enabled?: boolean;
          escalate_after_days?: number;
          escalation_emails?: string[];
          escalation_phones?: string[];
          id?: string;
          notify_student?: boolean;
          reminder_lead_days?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      thrive_followup_attachments: {
        Row: {
          created_at: string;
          doc_type: string;
          file_name: string;
          followup_id: string;
          id: string;
          mime_type: string | null;
          note: string | null;
          size_bytes: number | null;
          storage_path: string;
          updated_at: string;
          uploaded_by: string | null;
        };
        Insert: {
          created_at?: string;
          doc_type?: string;
          file_name: string;
          followup_id: string;
          id?: string;
          mime_type?: string | null;
          note?: string | null;
          size_bytes?: number | null;
          storage_path: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          created_at?: string;
          doc_type?: string;
          file_name?: string;
          followup_id?: string;
          id?: string;
          mime_type?: string | null;
          note?: string | null;
          size_bytes?: number | null;
          storage_path?: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "thrive_followup_attachments_followup_id_fkey";
            columns: ["followup_id"];
            isOneToOne: false;
            referencedRelation: "thrive_alert_followups";
            referencedColumns: ["id"];
          },
        ];
      };
      thrive_notification_prefs: {
        Row: {
          created_at: string;
          email: boolean;
          email_body_template: string | null;
          email_subject_template: string | null;
          event_type: string;
          id: string;
          in_portal: boolean;
          sms: boolean;
          sms_body_template: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          email?: boolean;
          email_body_template?: string | null;
          email_subject_template?: string | null;
          event_type: string;
          id?: string;
          in_portal?: boolean;
          sms?: boolean;
          sms_body_template?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          email?: boolean;
          email_body_template?: string | null;
          email_subject_template?: string | null;
          event_type?: string;
          id?: string;
          in_portal?: boolean;
          sms?: boolean;
          sms_body_template?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      thrive_risk_alerts: {
        Row: {
          acknowledged_at: string | null;
          acknowledged_by: string | null;
          advisor: string | null;
          assessment_id: string | null;
          assigned_to: string | null;
          band: string;
          closed_at: string | null;
          closed_by: string | null;
          closure_note: string | null;
          created_at: string;
          escalated: boolean;
          escalated_at: string | null;
          id: string;
          pass_probability: number | null;
          playbook: Json;
          programme_id: string;
          required_followups: number;
          respond_by: string | null;
          risk_band: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          advisor?: string | null;
          assessment_id?: string | null;
          assigned_to?: string | null;
          band: string;
          closed_at?: string | null;
          closed_by?: string | null;
          closure_note?: string | null;
          created_at?: string;
          escalated?: boolean;
          escalated_at?: string | null;
          id?: string;
          pass_probability?: number | null;
          playbook?: Json;
          programme_id: string;
          required_followups?: number;
          respond_by?: string | null;
          risk_band?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          advisor?: string | null;
          assessment_id?: string | null;
          assigned_to?: string | null;
          band?: string;
          closed_at?: string | null;
          closed_by?: string | null;
          closure_note?: string | null;
          created_at?: string;
          escalated?: boolean;
          escalated_at?: string | null;
          id?: string;
          pass_probability?: number | null;
          playbook?: Json;
          programme_id?: string;
          required_followups?: number;
          respond_by?: string | null;
          risk_band?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "thrive_risk_alerts_assessment_id_fkey";
            columns: ["assessment_id"];
            isOneToOne: false;
            referencedRelation: "progression_assessments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "thrive_risk_alerts_programme_id_fkey";
            columns: ["programme_id"];
            isOneToOne: false;
            referencedRelation: "support_programmes";
            referencedColumns: ["id"];
          },
        ];
      };
      thrive_student_checkins: {
        Row: {
          academic_status: string | null;
          academic_year: number;
          attendance_pct: number | null;
          classes_attended: number;
          classes_scheduled: number;
          concerns: string | null;
          created_at: string;
          id: string;
          programme_id: string | null;
          quarter: number;
          review_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status_update: string | null;
          student_id: string;
          submitted_at: string;
          support_requested: string | null;
          updated_at: string;
          wellbeing_notes: string | null;
          wellbeing_rating: number | null;
        };
        Insert: {
          academic_status?: string | null;
          academic_year: number;
          attendance_pct?: number | null;
          classes_attended?: number;
          classes_scheduled?: number;
          concerns?: string | null;
          created_at?: string;
          id?: string;
          programme_id?: string | null;
          quarter: number;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status_update?: string | null;
          student_id: string;
          submitted_at?: string;
          support_requested?: string | null;
          updated_at?: string;
          wellbeing_notes?: string | null;
          wellbeing_rating?: number | null;
        };
        Update: {
          academic_status?: string | null;
          academic_year?: number;
          attendance_pct?: number | null;
          classes_attended?: number;
          classes_scheduled?: number;
          concerns?: string | null;
          created_at?: string;
          id?: string;
          programme_id?: string | null;
          quarter?: number;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status_update?: string | null;
          student_id?: string;
          submitted_at?: string;
          support_requested?: string | null;
          updated_at?: string;
          wellbeing_notes?: string | null;
          wellbeing_rating?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "thrive_student_checkins_programme_id_fkey";
            columns: ["programme_id"];
            isOneToOne: false;
            referencedRelation: "support_programmes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "thrive_student_checkins_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      transport_schedules: {
        Row: {
          accommodation_id: string;
          active: boolean;
          created_at: string;
          created_by: string | null;
          days: string[];
          departure_time: string;
          destination: string | null;
          direction: string;
          id: string;
          notes: string | null;
          pickup_point: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          accommodation_id: string;
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          days?: string[];
          departure_time: string;
          destination?: string | null;
          direction?: string;
          id?: string;
          notes?: string | null;
          pickup_point?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string;
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          days?: string[];
          departure_time?: string;
          destination?: string | null;
          direction?: string;
          id?: string;
          notes?: string | null;
          pickup_point?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transport_schedules_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
        ];
      };
      universities: {
        Row: {
          billing_mode: Database["public"]["Enums"]["billing_mode"];
          created_at: string;
          credit_share_notes: string | null;
          credit_share_percent: number;
          id: string;
          institution_type: string;
          management_fee_percent: number;
          name: string;
          province: string | null;
          short_code: string | null;
          submitted_by: string | null;
          updated_at: string;
          verified: boolean;
          website: string | null;
        };
        Insert: {
          billing_mode?: Database["public"]["Enums"]["billing_mode"];
          created_at?: string;
          credit_share_notes?: string | null;
          credit_share_percent?: number;
          id?: string;
          institution_type?: string;
          management_fee_percent?: number;
          name: string;
          province?: string | null;
          short_code?: string | null;
          submitted_by?: string | null;
          updated_at?: string;
          verified?: boolean;
          website?: string | null;
        };
        Update: {
          billing_mode?: Database["public"]["Enums"]["billing_mode"];
          created_at?: string;
          credit_share_notes?: string | null;
          credit_share_percent?: number;
          id?: string;
          institution_type?: string;
          management_fee_percent?: number;
          name?: string;
          province?: string | null;
          short_code?: string | null;
          submitted_by?: string | null;
          updated_at?: string;
          verified?: boolean;
          website?: string | null;
        };
        Relationships: [];
      };
      university_agreements: {
        Row: {
          accommodation_id: string | null;
          agreement_type: string;
          batch_id: string | null;
          created_at: string;
          file_name: string | null;
          file_path: string;
          funder_id: string | null;
          id: string;
          provider_signature: string | null;
          provider_signature_name: string | null;
          provider_signed_at: string | null;
          provider_signed_by: string | null;
          status: string;
          title: string;
          university_id: string;
          university_signature: string | null;
          university_signature_name: string | null;
          university_signed_at: string | null;
          university_signed_by: string | null;
          updated_at: string;
          uploaded_by: string | null;
        };
        Insert: {
          accommodation_id?: string | null;
          agreement_type?: string;
          batch_id?: string | null;
          created_at?: string;
          file_name?: string | null;
          file_path: string;
          funder_id?: string | null;
          id?: string;
          provider_signature?: string | null;
          provider_signature_name?: string | null;
          provider_signed_at?: string | null;
          provider_signed_by?: string | null;
          status?: string;
          title: string;
          university_id: string;
          university_signature?: string | null;
          university_signature_name?: string | null;
          university_signed_at?: string | null;
          university_signed_by?: string | null;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          accommodation_id?: string | null;
          agreement_type?: string;
          batch_id?: string | null;
          created_at?: string;
          file_name?: string | null;
          file_path?: string;
          funder_id?: string | null;
          id?: string;
          provider_signature?: string | null;
          provider_signature_name?: string | null;
          provider_signed_at?: string | null;
          provider_signed_by?: string | null;
          status?: string;
          title?: string;
          university_id?: string;
          university_signature?: string | null;
          university_signature_name?: string | null;
          university_signed_at?: string | null;
          university_signed_by?: string | null;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "university_agreements_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "university_agreements_funder_id_fkey";
            columns: ["funder_id"];
            isOneToOne: false;
            referencedRelation: "funders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "university_agreements_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      university_credits: {
        Row: {
          amount_cents: number;
          application_id: string;
          basis_cents: number;
          basis_key: string;
          created_at: string;
          id: string;
          notes: string | null;
          paid_at: string | null;
          share_percent: number;
          status: string;
          student_id: string | null;
          university_id: string;
          updated_at: string;
        };
        Insert: {
          amount_cents?: number;
          application_id: string;
          basis_cents?: number;
          basis_key?: string;
          created_at?: string;
          id?: string;
          notes?: string | null;
          paid_at?: string | null;
          share_percent?: number;
          status?: string;
          student_id?: string | null;
          university_id: string;
          updated_at?: string;
        };
        Update: {
          amount_cents?: number;
          application_id?: string;
          basis_cents?: number;
          basis_key?: string;
          created_at?: string;
          id?: string;
          notes?: string | null;
          paid_at?: string | null;
          share_percent?: number;
          status?: string;
          student_id?: string | null;
          university_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "university_credits_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: true;
            referencedRelation: "applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "university_credits_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "university_credits_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      usage_events: {
        Row: {
          country: string | null;
          device: string | null;
          event_type: string;
          id: string;
          meta: Json;
          occurred_at: string;
          path: string | null;
          referrer: string | null;
          session_id: string | null;
          user_id: string | null;
        };
        Insert: {
          country?: string | null;
          device?: string | null;
          event_type?: string;
          id?: string;
          meta?: Json;
          occurred_at?: string;
          path?: string | null;
          referrer?: string | null;
          session_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          country?: string | null;
          device?: string | null;
          event_type?: string;
          id?: string;
          meta?: Json;
          occurred_at?: string;
          path?: string | null;
          referrer?: string | null;
          session_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      user_consents: {
        Row: {
          consent_type: string;
          consented_at: string;
          created_at: string;
          id: string;
          ip_address: string | null;
          user_agent: string | null;
          user_id: string;
          version: string;
          withdrawn_at: string | null;
        };
        Insert: {
          consent_type: string;
          consented_at?: string;
          created_at?: string;
          id?: string;
          ip_address?: string | null;
          user_agent?: string | null;
          user_id: string;
          version: string;
          withdrawn_at?: string | null;
        };
        Update: {
          consent_type?: string;
          consented_at?: string;
          created_at?: string;
          id?: string;
          ip_address?: string | null;
          user_agent?: string | null;
          user_id?: string;
          version?: string;
          withdrawn_at?: string | null;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      verification_acknowledgements: {
        Row: {
          acknowledged_at: string;
          acknowledged_by_user_id: string | null;
          created_at: string;
          id: string;
          notes: string | null;
          student_id: string;
          verification_id: string;
        };
        Insert: {
          acknowledged_at?: string;
          acknowledged_by_user_id?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          student_id: string;
          verification_id: string;
        };
        Update: {
          acknowledged_at?: string;
          acknowledged_by_user_id?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          student_id?: string;
          verification_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "verification_acknowledgements_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "verification_acknowledgements_verification_id_fkey";
            columns: ["verification_id"];
            isOneToOne: false;
            referencedRelation: "asset_verifications";
            referencedColumns: ["id"];
          },
        ];
      };
      voice_messages: {
        Row: {
          content: string;
          created_at: string;
          id: string;
          role: string;
          thread_id: string;
          user_id: string;
        };
        Insert: {
          content: string;
          created_at?: string;
          id?: string;
          role: string;
          thread_id: string;
          user_id: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          id?: string;
          role?: string;
          thread_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "voice_messages_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "voice_threads";
            referencedColumns: ["id"];
          },
        ];
      };
      voice_threads: {
        Row: {
          created_at: string;
          id: string;
          language: string;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          language?: string;
          title?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          language?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      whatsapp_concierge_sessions: {
        Row: {
          draft: Json;
          failed_attempts: number;
          locked_until: string | null;
          phone: string;
          state: string;
          student_id: string | null;
          updated_at: string;
          verified_until: string | null;
        };
        Insert: {
          draft?: Json;
          failed_attempts?: number;
          locked_until?: string | null;
          phone: string;
          state?: string;
          student_id?: string | null;
          updated_at?: string;
          verified_until?: string | null;
        };
        Update: {
          draft?: Json;
          failed_attempts?: number;
          locked_until?: string | null;
          phone?: string;
          state?: string;
          student_id?: string | null;
          updated_at?: string;
          verified_until?: string | null;
        };
        Relationships: [];
      };
      whatsapp_credit_bundles: {
        Row: {
          active: boolean;
          base_cost_cents: number;
          created_at: string;
          credits: number;
          currency: string;
          id: string;
          key: string;
          label: string;
          markup_percent: number;
          paddle_price_id: string | null;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          base_cost_cents: number;
          created_at?: string;
          credits: number;
          currency?: string;
          id?: string;
          key: string;
          label: string;
          markup_percent?: number;
          paddle_price_id?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          base_cost_cents?: number;
          created_at?: string;
          credits?: number;
          currency?: string;
          id?: string;
          key?: string;
          label?: string;
          markup_percent?: number;
          paddle_price_id?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      whatsapp_credit_purchases: {
        Row: {
          amount_cents: number | null;
          bundle_key: string | null;
          created_at: string;
          credits: number;
          currency: string | null;
          environment: string;
          id: string;
          paddle_transaction_id: string | null;
          source: string;
          status: string;
          user_id: string;
        };
        Insert: {
          amount_cents?: number | null;
          bundle_key?: string | null;
          created_at?: string;
          credits?: number;
          currency?: string | null;
          environment?: string;
          id?: string;
          paddle_transaction_id?: string | null;
          source?: string;
          status?: string;
          user_id: string;
        };
        Update: {
          amount_cents?: number | null;
          bundle_key?: string | null;
          created_at?: string;
          credits?: number;
          currency?: string | null;
          environment?: string;
          id?: string;
          paddle_transaction_id?: string | null;
          source?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      whatsapp_credit_wallets: {
        Row: {
          balance: number;
          created_at: string;
          id: string;
          lifetime_purchased: number;
          lifetime_used: number;
          owner_user_id: string;
          updated_at: string;
        };
        Insert: {
          balance?: number;
          created_at?: string;
          id?: string;
          lifetime_purchased?: number;
          lifetime_used?: number;
          owner_user_id: string;
          updated_at?: string;
        };
        Update: {
          balance?: number;
          created_at?: string;
          id?: string;
          lifetime_purchased?: number;
          lifetime_used?: number;
          owner_user_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      whatsapp_messages: {
        Row: {
          body: string;
          created_at: string;
          credits_used: number;
          direction: string;
          error: string | null;
          id: string;
          media_url: string | null;
          provider_ref: string | null;
          sender_user_id: string | null;
          status: string;
          thread_id: string;
        };
        Insert: {
          body: string;
          created_at?: string;
          credits_used?: number;
          direction: string;
          error?: string | null;
          id?: string;
          media_url?: string | null;
          provider_ref?: string | null;
          sender_user_id?: string | null;
          status?: string;
          thread_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          credits_used?: number;
          direction?: string;
          error?: string | null;
          id?: string;
          media_url?: string | null;
          provider_ref?: string | null;
          sender_user_id?: string | null;
          status?: string;
          thread_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "whatsapp_messages_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "whatsapp_threads";
            referencedColumns: ["id"];
          },
        ];
      };
      whatsapp_threads: {
        Row: {
          accommodation_id: string | null;
          archived: boolean;
          created_at: string;
          display_name: string | null;
          id: string;
          last_direction: string | null;
          last_message_at: string | null;
          last_message_preview: string | null;
          owner_user_id: string;
          phone: string;
          student_id: string | null;
          unread_count: number;
          updated_at: string;
        };
        Insert: {
          accommodation_id?: string | null;
          archived?: boolean;
          created_at?: string;
          display_name?: string | null;
          id?: string;
          last_direction?: string | null;
          last_message_at?: string | null;
          last_message_preview?: string | null;
          owner_user_id: string;
          phone: string;
          student_id?: string | null;
          unread_count?: number;
          updated_at?: string;
        };
        Update: {
          accommodation_id?: string | null;
          archived?: boolean;
          created_at?: string;
          display_name?: string | null;
          id?: string;
          last_direction?: string | null;
          last_message_at?: string | null;
          last_message_preview?: string | null;
          owner_user_id?: string;
          phone?: string;
          student_id?: string | null;
          unread_count?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "whatsapp_threads_accommodation_id_fkey";
            columns: ["accommodation_id"];
            isOneToOne: false;
            referencedRelation: "accommodations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "whatsapp_threads_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      accommodations_public: {
        Row: {
          accreditation_expires_on: string | null;
          accreditation_status: Database["public"]["Enums"]["accreditation_status"] | null;
          address: string | null;
          campus_id: string | null;
          campus_name: string | null;
          created_at: string | null;
          description: string | null;
          distance_from_campus_km: number | null;
          has_backup_power: boolean | null;
          has_daily_meals: boolean | null;
          has_fire_safety_cert: boolean | null;
          has_health_safety_cert: boolean | null;
          has_security_24_7: boolean | null;
          has_study_areas: boolean | null;
          has_transport_service: boolean | null;
          has_wifi: boolean | null;
          has_zoning_cert: boolean | null;
          id: string | null;
          name: string | null;
          photos: string[] | null;
          total_rooms: number | null;
          university_id: string | null;
          university_name: string | null;
          updated_at: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      _actor_email: { Args: never; Returns: string };
      _campus_facility_managers: {
        Args: { _university_id: string };
        Returns: string[];
      };
      _landlord_payout_blockers: {
        Args: { _accommodation_id: string | null; _merchant_id: string | null };
        Returns: {
          code: string;
          message: string;
        }[];
      };
      _log_security_alert_event: {
        Args: {
          _actor: string;
          _alert_id: string;
          _detail: string;
          _event: string;
        };
        Returns: undefined;
      };
      _my_verified_email: { Args: never; Returns: string };
      _notify_emergency: {
        Args: {
          _body: string;
          _event_type: string;
          _link: string;
          _metadata: Json;
          _title: string;
          _user_ids: string[];
        };
        Returns: undefined;
      };
      _notify_users: {
        Args: {
          _body: string;
          _category: string;
          _event_type: string;
          _link: string;
          _metadata: Json;
          _title: string;
          _user_ids: string[];
        };
        Returns: undefined;
      };
      _record_permission_change: {
        Args: {
          _command_tag: string;
          _details: Json;
          _object_identity: string;
          _object_type: string;
        };
        Returns: undefined;
      };
      _student_user_id: { Args: { _student_id: string }; Returns: string };
      accommodation_is_accredited: {
        Args: { _accommodation_id: string };
        Returns: boolean;
      };
      accommodation_university_ids: {
        Args: { _accommodation_id: string };
        Returns: string[];
      };
      accreditation_decision_reasons: {
        Args: { _application_id: string };
        Returns: Json;
      };
      accreditation_decision_summary: {
        Args: {
          _cond: number;
          _outcome: string;
          _pass: number;
          _reasons: Json;
          _total: number;
        };
        Returns: string;
      };
      accreditation_missing_mandatory: {
        Args: { _application_id: string };
        Returns: string[];
      };
      add_whatsapp_credits: {
        Args: { _amount: number; _user: string };
        Returns: number;
      };
      admin_add_student_and_place: {
        Args: {
          _bed_label?: string;
          _email?: string;
          _first_name: string;
          _id_number?: string;
          _last_name: string;
          _lease_end: string;
          _lease_start: string;
          _monthly_rate?: number;
          _phone?: string;
          _room_id: string;
          _student_number?: string;
        };
        Returns: string;
      };
      admin_delete_accommodation: { Args: { _id: string }; Returns: undefined };
      admin_link_applicant_to_student: {
        Args: { _applicant_student_id: string; _target_student_id: string };
        Returns: string;
      };
      admin_set_student_self_link: {
        Args: { _enabled: boolean };
        Returns: undefined;
      };
      alumni_audience: {
        Args: { _audience: Json; _university_id: string };
        Returns: {
          alumni_id: string;
          can_notify: boolean;
          email: string;
          full_name: string;
          graduation_year: number;
        }[];
      };
      alumni_partner_university: {
        Args: { _partner_id: string };
        Returns: string;
      };
      alumni_university: { Args: { _alumni_id: string }; Returns: string };
      application_reason_allowed: {
        Args: {
          _code: string;
          _status: Database["public"]["Enums"]["application_status"];
        };
        Returns: boolean;
      };
      application_transition_allowed: {
        Args: {
          _from: Database["public"]["Enums"]["application_status"];
          _to: Database["public"]["Enums"]["application_status"];
        };
        Returns: boolean;
      };
      assign_staff_university: {
        Args: { _university_id: string; _user_id: string };
        Returns: undefined;
      };
      book_university_credit: {
        Args: { _application_id: string; _university_id: string };
        Returns: undefined;
      };
      campus_inspection_reminders: { Args: never; Returns: number };
      campus_route_team: {
        Args: {
          _facility_id: string;
          _item: string;
          _trade: string;
          _university_id: string;
          _zone: string;
        };
        Returns: string;
      };
      can_access_finance_invoice: { Args: { _name: string }; Returns: boolean };
      can_direct_student_funds: {
        Args: { _student_id: string };
        Returns: boolean;
      };
      can_manage_allowance_rules: {
        Args: { _funder_id: string };
        Returns: boolean;
      };
      can_manage_alumni: { Args: { _university_id: string }; Returns: boolean };
      can_manage_cleaning_photo: { Args: { _name: string }; Returns: boolean };
      can_manage_support: { Args: never; Returns: boolean };
      can_manage_university: {
        Args: { _university_id: string };
        Returns: boolean;
      };
      can_manage_university_dept: {
        Args: { _dept: string; _university_id: string };
        Returns: boolean;
      };
      can_transition_application: {
        Args: {
          _application_id: string;
          _to: Database["public"]["Enums"]["application_status"];
          _user_id: string;
        };
        Returns: boolean;
      };
      can_view_allowance_rules: {
        Args: { _funder_id: string };
        Returns: boolean;
      };
      can_view_building: {
        Args: { _accommodation_id: string };
        Returns: boolean;
      };
      can_view_building_student: {
        Args: { _student_id: string };
        Returns: boolean;
      };
      can_view_cleaning_photo: { Args: { _name: string }; Returns: boolean };
      can_view_job_message: { Args: { _context: string }; Returns: boolean };
      can_view_security_alert: { Args: { _alert_id: string }; Returns: boolean };
      can_view_student_id_doc: { Args: { _owner: string }; Returns: boolean };
      can_view_support: { Args: never; Returns: boolean };
      cancel_security_alert: {
        Args: { _alert_id: string; _note?: string };
        Returns: undefined;
      };
      capture_accommodation_location: {
        Args: {
          _accommodation_id: string;
          _accuracy_m: number;
          _device_id: string;
          _latitude: number;
          _longitude: number;
        };
        Returns: undefined;
      };
      claim_my_alumni_records: { Args: never; Returns: number };
      claim_student_record: { Args: { _reference: string }; Returns: string };
      close_maintenance_request: {
        Args: { _reason?: string; _request_id: string };
        Returns: undefined;
      };
      close_mentorship_request: {
        Args: { _request_id: string };
        Returns: undefined;
      };
      compute_accreditation_score: {
        Args: { _application_id: string };
        Returns: undefined;
      };
      consume_pay_authorization_attempt: {
        Args: {
          _actor_user_id: string;
          _bucket: string;
          _max_attempts: number;
          _window_seconds: number;
        };
        Returns: boolean;
      };
      consume_whatsapp_credits: {
        Args: { _amount?: number; _user: string };
        Returns: number;
      };
      contractor_confirm_visit: {
        Args: { _accepted_by: string; _request_id: string };
        Returns: undefined;
      };
      contractor_my_jobs: {
        Args: never;
        Returns: {
          accommodation_id: string;
          accommodation_name: string;
          assigned_at: string;
          category: string;
          common_area: string;
          completed_at: string;
          created_at: string;
          description: string;
          due_at: string;
          final_cost: number;
          id: string;
          job_card_number: string;
          my_rating: number;
          priority: string;
          provider_acknowledged_at: string;
          provider_notes: string;
          quoted_cost: number;
          room_label: string;
          scheduled_for: string;
          status: string;
          student_id: string;
          student_name: string;
          title: string;
          work_started_at: string;
        }[];
      };
      contractor_schedule_visit: {
        Args: { _request_id: string; _scheduled_for: string };
        Returns: undefined;
      };
      contractor_update_job_status: {
        Args: {
          _completed_by_name?: string;
          _notes?: string;
          _request_id: string;
          _status: string;
        };
        Returns: undefined;
      };
      copy_accreditation_scorecard: {
        Args: {
          _name: string;
          _source_id: string;
          _university_id: string;
          _version: string;
        };
        Returns: string;
      };
      current_contractor_id: { Args: never; Returns: string };
      current_reseller_id: { Args: never; Returns: string };
      current_student_id: { Args: never; Returns: string };
      decide_maintenance_quote: {
        Args: { _approve: boolean; _notes?: string | null; _request_id: string };
        Returns: string;
      };
      decide_quote: {
        Args: { _approve: boolean; _quote_id: string; _reason?: string };
        Returns: string;
      };
      employer_org_contact: {
        Args: { _employer_id: string };
        Returns: {
          contact_email: string;
          contact_phone: string;
        }[];
      };
      employer_org_verified: {
        Args: { _employer_id: string };
        Returns: boolean;
      };
      ensure_standard_certificates: {
        Args: { _scorecard_id: string };
        Returns: undefined;
      };
      escrow_release_allowed: {
        Args: { _accommodation_id: string; _funder_id: string };
        Returns: boolean;
      };
      expire_lapsed_allocations: { Args: never; Returns: number };
      facility_fee_rate: { Args: never; Returns: number };
      funded_match_for_building: {
        Args: { _accommodation_id: string; _year: number };
        Returns: {
          decided_at: string;
          decision: string;
          decision_notes: string;
          full_name: string;
          funded: boolean;
          funded_by: string;
          funded_name: string;
          funding_categories: string[];
          review_id: string;
          source: string;
          student_number: string;
        }[];
      };
      funder_sees_accommodation: {
        Args: { _accommodation_id: string };
        Returns: boolean;
      };
      funds_bursary: { Args: { _bursary_id: string }; Returns: boolean };
      funds_student: { Args: { _student_id: string }; Returns: boolean };
      gap_request_university: {
        Args: { _req_acc: string; _req_student: string; _req_user: string };
        Returns: string[];
      };
      generate_monthly_invoices: { Args: { _period?: string }; Returns: number };
      generate_provider_invoice: {
        Args: { _request_id: string; _vat_rate?: number };
        Returns: string;
      };
      get_maintenance_accommodation_options: {
        Args: never;
        Returns: {
          id: string;
          name: string;
        }[];
      };
      has_active_building_subscription: {
        Args: { check_env?: string; user_uuid: string };
        Returns: boolean;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      import_building_applications: {
        Args: { _accommodation_id: string; _year: number };
        Returns: number;
      };
      is_alumni_message_recipient: {
        Args: { _message_id: string };
        Returns: boolean;
      };
      is_alumni_partner_member: {
        Args: { _partner_id: string };
        Returns: boolean;
      };
      is_alumnus_of: { Args: { _university_id: string }; Returns: boolean };
      is_assigned_contractor: {
        Args: { _provider_id: string };
        Returns: boolean;
      };
      is_billing_month: { Args: { _d?: string }; Returns: boolean };
      is_campus_team_member: { Args: { _team_id: string }; Returns: boolean };
      is_critical_secured_object: {
        Args: { _identity: string };
        Returns: boolean;
      };
      is_job_contractor: { Args: { _request_id: string }; Returns: boolean };
      is_job_payer: { Args: { _request_id: string }; Returns: boolean };
      is_maintenance_operator: { Args: { _user_id: string }; Returns: boolean };
      is_maintenance_staff: { Args: { _user_id: string }; Returns: boolean };
      is_pay_operator: { Args: never; Returns: boolean };
      is_portfolio_admin: { Args: never; Returns: boolean };
      is_reseller: { Args: never; Returns: boolean };
      is_residence_rep: {
        Args: { _accommodation_id: string };
        Returns: boolean;
      };
      is_resident_of: {
        Args: { _accommodation_id: string; _room_id?: string };
        Returns: boolean;
      };
      is_security_company_member: {
        Args: { _company_id: string };
        Returns: boolean;
      };
      is_student_owner: { Args: { _student_id: string }; Returns: boolean };
      is_verified_provider: { Args: never; Returns: boolean };
      job_doc_folder_access: {
        Args: { _folder: string; _write_kind?: string };
        Returns: boolean;
      };
      landlord_payout_blockers: {
        Args: { _accommodation_id: string; _merchant_id?: string };
        Returns: {
          code: string;
          message: string;
        }[];
      };
      list_alumni_mentors: {
        Args: never;
        Returns: {
          employer_name: string;
          field_of_study: string;
          full_name: string;
          graduation_year: number;
          id: string;
          industry: string;
          job_title: string;
          linkedin_url: string;
          mentor_bio: string;
          mentor_topics: string[];
          qualification: string;
          university_name: string;
        }[];
      };
      list_public_accommodations: {
        Args: never;
        Returns: {
          accreditation_expires_on: string;
          accreditation_status: Database["public"]["Enums"]["accreditation_status"];
          address: string;
          campus_id: string;
          campus_name: string;
          created_at: string;
          description: string;
          distance_from_campus_km: number;
          has_backup_power: boolean;
          has_daily_meals: boolean;
          has_fire_safety_cert: boolean;
          has_health_safety_cert: boolean;
          has_security_24_7: boolean;
          has_study_areas: boolean;
          has_transport_service: boolean;
          has_wifi: boolean;
          has_zoning_cert: boolean;
          id: string;
          name: string;
          photos: string[];
          total_rooms: number;
          university_id: string;
          university_name: string;
          updated_at: string;
        }[];
      };
      list_university_staff: {
        Args: { _university_id: string };
        Returns: {
          departments: string[];
          email: string;
          full_name: string;
          user_id: string;
        }[];
      };
      log_residence_photo_access: {
        Args: {
          _accommodation_id: string;
          _granted: boolean;
          _path?: string;
          _photo_count: number;
          _reason?: string;
        };
        Returns: undefined;
      };
      log_security_event: {
        Args: {
          _action: string;
          _actor_email?: string;
          _actor_id?: string;
          _category: string;
          _detail?: Json;
          _outcome?: string;
          _subject?: string;
        };
        Returns: undefined;
      };
      login_attempt_status: {
        Args: { _email: string };
        Returns: {
          failures: number;
          locked: boolean;
          retry_after: string;
        }[];
      };
      login_lockout_config: {
        Args: never;
        Returns: {
          lock_minutes: number;
          max_failures: number;
          window_minutes: number;
        }[];
      };
      management_fee_overview: {
        Args: never;
        Returns: {
          billing_mode: string;
          fee_amount: number;
          fee_percent: number;
          funds_managed: number;
          party_id: string;
          party_name: string;
          party_type: string;
        }[];
      };
      mark_room_tidied: {
        Args: { _note_id: string; _reply?: string };
        Returns: undefined;
      };
      my_alumni_university_ids: { Args: never; Returns: string[] };
      my_maintenance_buildings: {
        Args: never;
        Returns: {
          id: string;
          name: string;
        }[];
      };
      my_security_contacts: {
        Args: never;
        Returns: {
          accommodation_id: string;
          contact_phone: string;
          residence_name: string;
          room_number: string;
          security_company_name: string;
          security_company_phone: string;
          security_phone: string;
        }[];
      };
      my_staff_departments: { Args: never; Returns: string[] };
      next_job_card_number: { Args: never; Returns: string };
      open_remediation_plan: {
        Args: {
          _application_id: string;
          _resubmission_date: string;
          _summary?: string;
        };
        Returns: string;
      };
      opportunity_analytics: {
        Args: { _days?: number };
        Returns: {
          applications: number;
          clicks: number;
          created_at: string;
          impressions: number;
          is_active: boolean;
          opportunity_id: string;
          provider_org: string;
          title: string;
          type: string;
          unique_impressions: number;
          unique_viewers: number;
          views: number;
        }[];
      };
      owns_accommodation: {
        Args: { _accommodation_id: string };
        Returns: boolean;
      };
      owns_accreditation_application: {
        Args: { _app_id: string };
        Returns: boolean;
      };
      owns_alumni: { Args: { _alumni_id: string }; Returns: boolean };
      owns_employer_org: { Args: { _employer_id: string }; Returns: boolean };
      owns_funder: { Args: { _funder_id: string }; Returns: boolean };
      owns_open_accreditation_application: {
        Args: { _app_id: string };
        Returns: boolean;
      };
      owns_pay_wallet: { Args: { _wallet_id: string }; Returns: boolean };
      owns_room: { Args: { _room_id: string }; Returns: boolean };
      owns_support_programme: {
        Args: { _programme_id: string };
        Returns: boolean;
      };
      partner_is_verified: { Args: { _user_id: string }; Returns: boolean };
      pay_escrow_balances: {
        Args: { _account_id: string };
        Returns: {
          available: number;
          deposits: number;
          fees: number;
          opening: number;
          reserved: number;
          reversals: number;
          settled: number;
        }[];
      };
      pay_resolve_fee: {
        Args: {
          _amount: number;
          _category?: string | null;
          _funder_id?: string | null;
          _merchant_id?: string | null;
          _on?: string | null;
          _programme_code?: string | null;
          _university_id?: string | null;
        };
        Returns: {
          fee_amount: number;
          fee_payer: string;
          fee_rate: number;
          rule_id: string;
        }[];
      };
      pay_wallet_balance: {
        Args: { _category?: string; _wallet_id: string };
        Returns: number;
      };
      platform_usage_overview: {
        Args: { _from: string; _to: string };
        Returns: Json;
      };
      pricing_amount: { Args: { _key: string }; Returns: number };
      provider_acknowledge_maintenance_request: {
        Args: { _accepted_by?: string; _token: string };
        Returns: string;
      };
      provider_add_maintenance_photos: {
        Args: { _paths: string[]; _token: string };
        Returns: number;
      };
      provider_bursary_overview: {
        Args: never;
        Returns: {
          academic_year: number;
          accommodation_id: string;
          accommodation_name: string;
          bursary_accommodation_amount: number;
          bursary_status: string;
          disbursed_paid: number;
          disbursed_pending: number;
          funder_name: string;
          invoiced: number;
          received: number;
          room_label: string;
          student_id: string;
          student_name: string;
        }[];
      };
      provider_complete_maintenance_request: {
        Args: {
          _completed_by_name?: string;
          _final_cost?: number;
          _notes?: string;
          _token: string;
        };
        Returns: string;
      };
      provider_finance_accommodation: {
        Args: { _accommodation_id: string };
        Returns: boolean;
      };
      provider_get_maintenance_request: {
        Args: { _token: string };
        Returns: {
          accommodation_name: string;
          area_type: string;
          category: string;
          common_area: string;
          completed_at: string;
          completed_by_name: string;
          created_at: string;
          description: string;
          due_at: string;
          id: string;
          invoice_amount: number;
          invoice_labour_amount: number;
          invoice_materials_amount: number;
          invoice_number: string;
          invoice_submitted_at: string;
          invoice_vat_amount: number;
          job_card_number: string;
          payment_request_id: string;
          payment_request_reference: string;
          payment_request_status: string;
          photo_count: number;
          priority: string;
          provider_accepted_by: string;
          provider_acknowledged_at: string;
          provider_name: string;
          provider_notes: string;
          provider_on_retainer: boolean;
          quote_amount: number;
          quote_decided_at: string;
          quote_decision_notes: string;
          quote_labour_amount: number;
          quote_materials_amount: number;
          quote_notes: string;
          quote_status: string;
          quote_submitted_at: string;
          reporter_name: string;
          reporter_role: string;
          room_number: string;
          status: string;
          title: string;
        }[];
      };
      provider_owns_application: {
        Args: { _application_id: string };
        Returns: boolean;
      };
      provider_sees_student: { Args: { _student_id: string }; Returns: boolean };
      provider_sign_university_agreement: {
        Args: { _id: string; _name: string; _signature: string };
        Returns: undefined;
      };
      provider_submit_invoice:
        | {
            Args: {
              _amount: number;
              _by?: string | null;
              _file_name?: string | null;
              _file_path?: string | null;
              _invoice_number: string;
              _token: string;
              _vat_amount?: number;
            };
            Returns: string;
          }
        | {
            Args: {
              _amount: number;
              _by?: string | null;
              _file_name?: string | null;
              _file_path?: string | null;
              _invoice_number: string;
              _labour?: number | null;
              _materials?: number | null;
              _token: string;
              _vat_amount?: number;
            };
            Returns: string;
          };
      provider_submit_quote:
        | {
            Args: {
              _amount: number;
              _by?: string;
              _notes?: string;
              _token: string;
            };
            Returns: string;
          }
        | {
            Args: {
              _amount: number;
              _by?: string;
              _labour?: number;
              _materials?: number;
              _notes?: string;
              _token: string;
            };
            Returns: string;
          };
      provider_update_maintenance_status: {
        Args: {
          _completed_by_name?: string;
          _final_cost?: number;
          _notes?: string;
          _status: string;
          _token: string;
        };
        Returns: string;
      };
      purge_login_attempts: { Args: never; Returns: undefined };
      purge_rate_limit_events: { Args: never; Returns: undefined };
      raise_security_alert: {
        Args: {
          _accommodation_id?: string;
          _accuracy_m?: number;
          _alert_type?: string;
          _latitude?: number;
          _longitude?: number;
          _message?: string;
        };
        Returns: string;
      };
      record_login_attempt: {
        Args: {
          _email: string;
          _reason?: string;
          _succeeded: boolean;
          _user_agent?: string;
        };
        Returns: undefined;
      };
      record_referral_click: {
        Args: { _code: string; _target?: string };
        Returns: undefined;
      };
      record_suspicious_request: {
        Args: {
          _actor_email?: string;
          _actor_user_id?: string;
          _details?: Json;
          _error_code?: string;
          _error_message?: string;
          _event_type: string;
          _path?: string;
          _surface: string;
        };
        Returns: string;
      };
      register_photo_capture: {
        Args: {
          _accommodation_id?: string;
          _accuracy_m: number;
          _context: string;
          _device_id: string;
          _device_label: string;
          _device_time?: string;
          _latitude: number;
          _longitude: number;
        };
        Returns: {
          captured_at: string;
          id: string;
        }[];
      };
      register_photo_capture_by_job_link: {
        Args: {
          _accuracy_m: number;
          _device_id: string;
          _device_label: string;
          _device_time?: string;
          _latitude: number;
          _longitude: number;
          _token: string;
        };
        Returns: {
          captured_at: string;
          id: string;
        }[];
      };
      report_campus_issue: {
        Args: {
          _description?: string | null;
          _facility_id?: string | null;
          _item_code: string;
          _location_detail?: string | null;
          _priority?: string;
          _title: string;
          _trade?: string | null;
          _zone_type: string;
        };
        Returns: string;
      };
      report_suspicious_request: {
        Args: {
          _details?: Json;
          _error_code?: string;
          _error_message?: string;
          _event_type: string;
          _path?: string;
          _surface: string;
        };
        Returns: undefined;
      };
      request_alumni_mentor: {
        Args: { _alumni_id: string; _message: string; _topic: string };
        Returns: string;
      };
      request_new_institution: {
        Args: { _institution_type?: string; _name: string; _province?: string };
        Returns: string;
      };
      reseller_buildings: {
        Args: never;
        Returns: {
          accommodation_id: string;
          accreditation_status: string;
          active_students: number;
          address: string;
          month_commission_cents: number;
          name: string;
          photo: string;
          referral_id: string;
          total_commission_cents: number;
          total_rooms: number;
        }[];
      };
      reseller_ledger: { Args: never; Returns: Json };
      reseller_owns_accommodation: {
        Args: { _accommodation_id: string };
        Returns: boolean;
      };
      reseller_rate: { Args: { _kind: string }; Returns: number };
      reseller_referral_analytics: { Args: never; Returns: Json };
      reseller_students: {
        Args: never;
        Returns: {
          accommodation_id: string;
          accommodation_name: string;
          allocation_id: string;
          allocation_status: string;
          bed_label: string;
          charge_status: string;
          commission_cents: number;
          commission_status: string;
          lease_start: string;
          room_number: string;
          student_id: string;
          student_name: string;
        }[];
      };
      residence_manager_user_ids: {
        Args: { _accommodation_id: string };
        Returns: string[];
      };
      resolve_escrow_account: {
        Args: { _accommodation_id: string | null; _funder_id: string | null };
        Returns: {
          agent_user_id: string;
          id: string;
          name: string;
          status: string;
        }[];
      };
      respond_mentorship_request: {
        Args: { _accept: boolean; _reply: string; _request_id: string };
        Returns: undefined;
      };
      respond_security_alert: {
        Args: { _alert_id: string; _note?: string | null; _status: string };
        Returns: undefined;
      };
      revenue_overview: {
        Args: never;
        Returns: {
          amount_cents: number;
          institution: string;
          month: string;
          stream: string;
          txn_count: number;
        }[];
      };
      review_provider_document: {
        Args: { _approve: boolean; _document_id: string; _reason?: string };
        Returns: string;
      };
      security_alert_recipient_ids: {
        Args: { _accommodation_id: string };
        Returns: string[];
      };
      security_company_alerts: {
        Args: never;
        Returns: {
          alert_type: string;
          company_accepted_at: string;
          company_eta_minutes: number;
          company_id: string;
          company_name: string;
          company_on_scene_at: string;
          company_responder_name: string;
          company_status: string;
          created_at: string;
          id: string;
          latitude: number;
          location_accuracy_m: number;
          longitude: number;
          message: string;
          residence_address: string;
          residence_name: string;
          residence_phone: string;
          resolution_note: string;
          resolved_at: string;
          room_number: string;
          security_desk_phone: string;
          status: string;
        }[];
      };
      security_company_member_ids: {
        Args: { _company_id: string };
        Returns: string[];
      };
      security_company_respond: {
        Args: {
          _action: string;
          _alert_id: string;
          _eta_minutes?: number;
          _note?: string;
          _responder_name?: string;
        };
        Returns: undefined;
      };
      send_alumni_message: {
        Args: {
          _audience: Json;
          _body: string;
          _kind: string;
          _link_url: string;
          _subject: string;
          _university_id: string;
        };
        Returns: Json;
      };
      send_compliance_expiry_reminders: { Args: never; Returns: number };
      send_invoice_reminders: { Args: never; Returns: number };
      set_residence_security_company: {
        Args: { _accommodation_id: string; _company_id: string | null };
        Returns: undefined;
      };
      set_residence_security_phone: {
        Args: { _accommodation_id: string; _phone: string };
        Returns: undefined;
      };
      set_staff_departments: {
        Args: { _departments: string[]; _user_id: string };
        Returns: undefined;
      };
      signing_reseller: {
        Args: { _accommodation_id: string };
        Returns: {
          referral_id: string;
          reseller_id: string;
        }[];
      };
      staff_finance_sees_accommodation: {
        Args: { _accommodation_id: string };
        Returns: boolean;
      };
      staff_in_department: { Args: { _dept: string }; Returns: boolean };
      staff_scope_university: {
        Args: { _university_id: string };
        Returns: boolean;
      };
      staff_scope_university_dept: {
        Args: { _dept: string; _university_id: string };
        Returns: boolean;
      };
      staff_sees_accommodation: {
        Args: { _accommodation_id: string };
        Returns: boolean;
      };
      staff_sees_accreditation_application: {
        Args: { _app_id: string };
        Returns: boolean;
      };
      staff_sees_campus: { Args: { _campus_id: string }; Returns: boolean };
      staff_sees_room: { Args: { _room_id: string }; Returns: boolean };
      staff_sees_student: { Args: { _student_id: string }; Returns: boolean };
      staff_university_id: { Args: never; Returns: string };
      student_allocated_to_room: {
        Args: { _room_id: string };
        Returns: boolean;
      };
      student_can_see_maintenance: {
        Args: { _accommodation_id: string; _room_id: string };
        Returns: boolean;
      };
      student_in_accommodation: {
        Args: { _accommodation_id: string };
        Returns: boolean;
      };
      student_linked_to_merchant: {
        Args: { _merchant_id: string };
        Returns: boolean;
      };
      student_self_link_enabled: { Args: never; Returns: boolean };
      submit_housing_application: {
        Args: {
          _academic_year?: number;
          _accommodation_id?: string;
          _applicant_full_name?: string;
          _applicant_id_number?: string;
          _applicant_id_type?: string;
          _campus_id?: string;
          _course_of_study?: string;
          _course_year?: number;
          _expected_completion_year?: number;
          _funder_liability_accepted?: boolean;
          _funder_liability_signed_name?: string;
          _funder_name?: string;
          _funding_amount?: number;
          _funding_contact_email?: string;
          _funding_contact_person?: string;
          _funding_contact_phone?: string;
          _funding_reference?: string;
          _funding_type?: string;
          _next_of_kin_email?: string;
          _next_of_kin_name?: string;
          _next_of_kin_phone?: string;
          _next_of_kin_relationship?: string;
          _notes?: string;
          _passport_country?: string;
          _passport_expiry?: string;
          _payer_email?: string;
          _payer_employer?: string;
          _payer_id_number?: string;
          _payer_name?: string;
          _payer_phone?: string;
          _payer_relationship?: string;
          _preferred_room_type?: Database["public"]["Enums"]["room_type"];
          _year_of_study?: number;
        };
        Returns: string;
      };
      submit_reinspection: {
        Args: { _remediation_id: string };
        Returns: string;
      };
      suggest_alumni_mentor: {
        Args: { _alumni_id: string; _note: string; _request_id: string };
        Returns: string;
      };
      thrive_band: { Args: { _risk_band: string }; Returns: string };
      transport_delivery_history: {
        Args: { _accommodation_id: string };
        Returns: {
          body: string;
          notification_id: string;
          read_at: string;
          recipient_email: string;
          recipient_name: string;
          recipient_role: string;
          schedule_id: string;
          sent_at: string;
          title: string;
        }[];
      };
      university_accommodation_ids: {
        Args: { _university_id: string };
        Returns: string[];
      };
      university_accommodation_overview: {
        Args: { _university_id: string };
        Returns: {
          accommodation_id: string;
          accreditation_status: string;
          address: string;
          beds: number;
          campus_name: string;
          description: string;
          issues_this_week: number;
          landlord_name: string;
          name: string;
          occupied: number;
          open_issues: number;
          overdue_30: number;
          owner_university_id: string;
          ownership: string;
          photos: string[];
          vacant: number;
        }[];
      };
      university_applications: {
        Args: { _university_id: string };
        Returns: {
          academic_year: number;
          applicant_full_name: string;
          campus_name: string;
          document_count: number;
          funder_name: string;
          funding_type: string;
          id: string;
          notes: string;
          preferred_room_type: string;
          residence_name: string;
          reviewed_at: string;
          screening_notes: string;
          status: string;
          student_email: string;
          student_id: string;
          student_name: string;
          student_number: string;
          submitted_at: string;
        }[];
      };
      university_commercial_terms: {
        Args: never;
        Returns: {
          credit_share_notes: string;
          credit_share_percent: number;
          university_id: string;
        }[];
      };
      university_countersign_agreement: {
        Args: { _id: string; _name: string; _signature: string };
        Returns: undefined;
      };
      university_credit_summary: {
        Args: never;
        Returns: {
          credits: number;
          earned_cents: number;
          outstanding_cents: number;
          paid_cents: number;
          share_percent: number;
          university_id: string;
          university_name: string;
        }[];
      };
      university_decide_application: {
        Args: { _application_id: string; _notes?: string; _status: string };
        Returns: undefined;
      };
      university_decide_gap_request: {
        Args: { _id: string; _notes?: string; _status: string };
        Returns: undefined;
      };
      university_funded_residence_report: {
        Args: { _university_id: string; _year: number };
        Returns: {
          amount: number;
          bed: string;
          funder: string;
          funding_status: string;
          id_number: string;
          residence: string;
          residence_id: string;
          room: string;
          source: string;
          stay_status: string;
          student_name: string;
          student_number: string;
        }[];
      };
      university_funding_overview: {
        Args: { _university_id: string };
        Returns: Json;
      };
      university_gap_requests: {
        Args: { _university_id: string };
        Returns: {
          created_at: string;
          id: string;
          landlord_rate: number;
          monthly_shortfall: number;
          months_needed: number;
          nsfas_award: number;
          reason: string;
          residence: string;
          reviewed_at: string;
          reviewer_notes: string;
          status: string;
          student_name: string;
          total_requested: number;
        }[];
      };
      university_import_applications: {
        Args: { _rows: Json; _university_id: string };
        Returns: Json;
      };
      university_lease_acceptances: {
        Args: { _university_id: string };
        Returns: {
          accepted_at: string;
          doc_type: string;
          document_title: string;
          id: string;
          residence: string;
          signature_name: string;
          version: string;
        }[];
      };
      university_nexus_overview: {
        Args: { _university_id: string };
        Returns: {
          academic_goals_active: number;
          active_opportunities: number;
          gap_approved: number;
          gap_funded: number;
          gap_pending: number;
          gap_requests_total: number;
          nexus_profiles: number;
          opportunity_applied: number;
          opportunity_apps_total: number;
          opportunity_interested: number;
          opportunity_interview: number;
          opportunity_offer: number;
          students_count: number;
        }[];
      };
      university_opportunity_applications: {
        Args: { _university_id: string };
        Returns: {
          applied_at: string;
          closes_at: string;
          id: string;
          opportunity_title: string;
          opportunity_type: string;
          provider_org: string;
          status: string;
          student_name: string;
        }[];
      };
      university_portal_metrics: {
        Args: never;
        Returns: {
          application_count: number;
          campus_count: number;
          pending_count: number;
          rent_paid_amount: number;
          rent_payment_count: number;
          residence_count: number;
          university_id: string;
        }[];
      };
      update_campus_job: {
        Args: {
          _cost?: number | null;
          _issue_id: string;
          _note?: string | null;
          _status: string;
        };
        Returns: undefined;
      };
      update_partner_contact: {
        Args: {
          _contact_email: string;
          _contact_person: string;
          _contact_phone: string;
          _physical_address: string;
          _province: string;
          _verification_id: string;
          _website: string;
        };
        Returns: undefined;
      };
      verify_photo_capture: {
        Args: { _id: string };
        Returns: {
          accommodation_name: string;
          accuracy_m: number;
          captured_at: string;
          context: string;
          device_id: string;
          device_label: string;
          distance_from_residence_m: number;
          id: string;
          latitude: number;
          longitude: number;
        }[];
      };
      verify_photo_capture_code: {
        Args: { _code: string };
        Returns: {
          accommodation_name: string;
          accuracy_m: number;
          captured_at: string;
          context: string;
          device_id: string;
          device_label: string;
          distance_from_residence_m: number;
          id: string;
          latitude: number;
          longitude: number;
        }[];
      };
      whatsapp_balance: { Args: { _user: string }; Returns: number };
    };
    Enums: {
      accreditation_app_status:
        | "draft"
        | "submitted"
        | "under_review"
        | "inspection_scheduled"
        | "accredited"
        | "rejected"
        | "expired";
      accreditation_item_status: "pending" | "compliant" | "non_compliant" | "not_applicable";
      accreditation_status: "draft" | "pending" | "accredited" | "expired" | "rejected";
      allocation_status: "pending" | "active" | "ended" | "cancelled" | "waitlisted";
      app_role:
        | "super_admin"
        | "manager"
        | "student"
        | "funder"
        | "campus_admin"
        | "finance_officer"
        | "university_staff"
        | "accommodation_provider"
        | "employer"
        | "reseller"
        | "payment_approver"
        | "university_approver"
        | "grow_link_admin"
        | "alumni_officer";
      application_status:
        | "submitted"
        | "under_review"
        | "approved"
        | "rejected"
        | "waitlisted"
        | "withdrawn"
        | "room_allocated";
      asset_condition: "new" | "good" | "fair" | "poor" | "damaged" | "missing";
      billing_mode: "provider_subscription" | "university_managed";
      disbursement_category: "accommodation" | "transport" | "books" | "living_allowance";
      disbursement_status: "pending" | "paid" | "failed" | "reversed";
      enquiry_status: "new" | "in_progress" | "awaiting_reply" | "won" | "closed";
      gap_funding_status:
        | "draft"
        | "submitted"
        | "under_review"
        | "approved"
        | "rejected"
        | "funded";
      inspection_outcome: "pending" | "passed" | "failed" | "conditional";
      ledger_direction: "income" | "expense";
      ledger_source:
        | "funder_receipt"
        | "student_payment"
        | "rent_income"
        | "disbursement"
        | "maintenance_payment"
        | "service_fee"
        | "other";
      maintenance_area_type: "room" | "common_area";
      maintenance_category:
        | "electrical"
        | "plumbing"
        | "hot_water"
        | "cleaning"
        | "waste"
        | "doors_windows"
        | "appliances"
        | "carpentry"
        | "security"
        | "other"
        | "ict";
      maintenance_priority: "low" | "medium" | "high" | "urgent";
      maintenance_reporter_role: "student" | "house_rep" | "staff";
      maintenance_status:
        | "open"
        | "assigned"
        | "in_progress"
        | "awaiting_parts"
        | "completed"
        | "cancelled"
        | "paid";
      opportunity_app_status:
        | "interested"
        | "applied"
        | "interview"
        | "offer"
        | "rejected"
        | "withdrawn";
      opportunity_source: "admin" | "employer" | "ai_curated" | "alumni";
      opportunity_type:
        | "bursary"
        | "scholarship"
        | "internship"
        | "learnership"
        | "graduate_programme"
        | "job"
        | "entrepreneurship"
        | "vacation_work"
        | "apprenticeship"
        | "skills_programme"
        | "work_placement"
        | "fellowship"
        | "volunteering"
        | "part_time";
      partner_kind: "accommodation_provider" | "funder";
      partner_verification_status:
        | "pending"
        | "under_review"
        | "more_info"
        | "approved"
        | "rejected";
      provider_access_level: "view" | "operations" | "full";
      room_type: "single" | "sharing_double" | "sharing_triple" | "ensuite";
      verification_type: "intake" | "exit";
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
      accreditation_app_status: [
        "draft",
        "submitted",
        "under_review",
        "inspection_scheduled",
        "accredited",
        "rejected",
        "expired",
      ],
      accreditation_item_status: ["pending", "compliant", "non_compliant", "not_applicable"],
      accreditation_status: ["draft", "pending", "accredited", "expired", "rejected"],
      allocation_status: ["pending", "active", "ended", "cancelled", "waitlisted"],
      app_role: [
        "super_admin",
        "manager",
        "student",
        "funder",
        "campus_admin",
        "finance_officer",
        "university_staff",
        "accommodation_provider",
        "employer",
        "reseller",
        "payment_approver",
        "university_approver",
        "grow_link_admin",
        "alumni_officer",
      ],
      application_status: [
        "submitted",
        "under_review",
        "approved",
        "rejected",
        "waitlisted",
        "withdrawn",
        "room_allocated",
      ],
      asset_condition: ["new", "good", "fair", "poor", "damaged", "missing"],
      billing_mode: ["provider_subscription", "university_managed"],
      disbursement_category: ["accommodation", "transport", "books", "living_allowance"],
      disbursement_status: ["pending", "paid", "failed", "reversed"],
      enquiry_status: ["new", "in_progress", "awaiting_reply", "won", "closed"],
      gap_funding_status: ["draft", "submitted", "under_review", "approved", "rejected", "funded"],
      inspection_outcome: ["pending", "passed", "failed", "conditional"],
      ledger_direction: ["income", "expense"],
      ledger_source: [
        "funder_receipt",
        "student_payment",
        "rent_income",
        "disbursement",
        "maintenance_payment",
        "service_fee",
        "other",
      ],
      maintenance_area_type: ["room", "common_area"],
      maintenance_category: [
        "electrical",
        "plumbing",
        "hot_water",
        "cleaning",
        "waste",
        "doors_windows",
        "appliances",
        "carpentry",
        "security",
        "other",
        "ict",
      ],
      maintenance_priority: ["low", "medium", "high", "urgent"],
      maintenance_reporter_role: ["student", "house_rep", "staff"],
      maintenance_status: [
        "open",
        "assigned",
        "in_progress",
        "awaiting_parts",
        "completed",
        "cancelled",
        "paid",
      ],
      opportunity_app_status: [
        "interested",
        "applied",
        "interview",
        "offer",
        "rejected",
        "withdrawn",
      ],
      opportunity_source: ["admin", "employer", "ai_curated", "alumni"],
      opportunity_type: [
        "bursary",
        "scholarship",
        "internship",
        "learnership",
        "graduate_programme",
        "job",
        "entrepreneurship",
        "vacation_work",
        "apprenticeship",
        "skills_programme",
        "work_placement",
        "fellowship",
        "volunteering",
        "part_time",
      ],
      partner_kind: ["accommodation_provider", "funder"],
      partner_verification_status: ["pending", "under_review", "more_info", "approved", "rejected"],
      provider_access_level: ["view", "operations", "full"],
      room_type: ["single", "sharing_double", "sharing_triple", "ensuite"],
      verification_type: ["intake", "exit"],
    },
  },
} as const;
