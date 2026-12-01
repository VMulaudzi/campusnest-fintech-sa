DELETE FROM public.notifications WHERE event_type = 'suspicious_request' AND metadata->>'surface' = 'selftest';
DELETE FROM public.suspicious_request_alerts WHERE surface = 'selftest';