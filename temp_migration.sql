CREATE TABLE IF NOT EXISTS public.site_settings (
  key text NOT NULL,
  value text NOT NULL,
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT site_settings_pkey PRIMARY KEY (key)
);

INSERT INTO site_settings (key, value) 
VALUES ('delivery_charge_other_states', '30')
ON CONFLICT (key) DO NOTHING;

SELECT * FROM site_settings;
