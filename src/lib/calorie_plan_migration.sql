-- ============================================================
-- Calories: your plan (cut, maintain or bulk) + InBody scans
-- Run once in the Supabase SQL editor. Safe to run more than once.
-- Needs calories_schema.sql to have been run before.
-- ============================================================

-- 1. Plans. Each change of plan is its own row with the day it started,
--    so a day in the past is judged against the plan you had then.
--    A NULL number means "worked out from your weight, height and age".
CREATE TABLE IF NOT EXISTS calorie_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    start_date DATE NOT NULL, -- local date the plan started
    goal TEXT NOT NULL CHECK (goal IN ('cut', 'maintain', 'bulk')),
    target_weight_kg DECIMAL(5, 2),
    calories INTEGER, -- to eat in a day, before exercise is added
    protein_g INTEGER,
    water_ml INTEGER,
    workouts_per_week INTEGER NOT NULL DEFAULT 4,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, start_date)
);

ALTER TABLE calorie_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own calorie_plans" ON calorie_plans;
CREATE POLICY "Users can manage own calorie_plans" ON calorie_plans
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 2. InBody scans. Only the numbers read from the result sheet are kept,
--    never the photo. One row per scan day, so scans can be compared.
CREATE TABLE IF NOT EXISTS inbody_scans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    scan_date DATE NOT NULL,
    weight_kg DECIMAL(5, 2),
    skeletal_muscle_kg DECIMAL(5, 2),
    body_fat_pct DECIMAL(4, 1),
    body_fat_kg DECIMAL(5, 2),
    bmr INTEGER, -- calories a day at rest, from the sheet
    visceral_fat_level DECIMAL(4, 1),
    body_water_l DECIMAL(5, 2),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, scan_date)
);

ALTER TABLE inbody_scans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own inbody_scans" ON inbody_scans;
CREATE POLICY "Users can manage own inbody_scans" ON inbody_scans
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 3. Let the app see the new tables straight away
NOTIFY pgrst, 'reload schema';
