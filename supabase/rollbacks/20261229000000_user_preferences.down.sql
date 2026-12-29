-- Removes everyone's saved theme. The app then keeps using the copy in each browser.
DROP TABLE IF EXISTS public.user_preferences;
NOTIFY pgrst, 'reload schema';
