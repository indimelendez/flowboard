// From Supabase's TypeScript type generator (table types only).
// Regenerate after changing the schema.
export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '17.1'
  }
  public: {
    Tables: {
      cards: {
        Row: {
          assignee: string
          category_id: string | null
          column_id: string
          created_at: string
          due_date: string
          id: string
          positioned_at: string
          priority: string
          title: string
        }
        Insert: {
          assignee: string
          category_id?: string | null
          column_id?: string
          created_at?: string
          due_date: string
          id?: string
          positioned_at?: string
          priority: string
          title: string
        }
        Update: {
          assignee?: string
          category_id?: string | null
          column_id?: string
          created_at?: string
          due_date?: string
          id?: string
          positioned_at?: string
          priority?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: 'cards_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
    }
    Views: { [_ in never]: never }
    Functions: { [_ in never]: never }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}
