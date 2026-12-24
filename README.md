# masti\n\nPrivate accounts: run `private_follow_setup.sql` once in Supabase SQL Editor. It adds follow requests, accept/reject, profile privacy, and row-level protection for posts and the `masti-posts` media bucket. The bucket becomes private; the updated app signs media URLs for approved viewers. Keep your existing authenticated upload policy for each user folder.\n

## Latest update: Explore search profile photos
- Explore user search now selects `avatar_url` and displays each matching account profile picture next to its username and user ID.
- Accounts without a profile picture show the first letter of their username as a fallback.
- Private-account follow approval and post/media privacy setup remain included in `private_follow_setup.sql`.

## Private-account story privacy
Run `private_story_setup.sql` once in Supabase SQL Editor after `private_follow_setup.sql`. It restricts story rows and story media to the owner, public accounts, and approved followers. The app signs private story media URLs for viewing. Ensure the existing `masti-stories` upload policy still allows authenticated users to upload only into their own `<user_id>/` folder.
