# Drive keys

A program that keeps one folder of Kimono Drive up to date — a diary on a usb
stick that saves a copy every time it closes, a camera that drops its photos in
— needs to sign in as somebody. The phone app's bearer token is the wrong thing
to hand it: that token stands for the whole person, so a program carrying one
reaches every app's API, and a stick left on a train takes the account with it.

A **Drive key** stands for one folder instead.

## What a key may do

Checked in two places, so neither alone has to be right:

- **`lib/api-v1.ts`** only authenticates a key on the routes an upload needs:
  `POST /api/v1/drive/uploads`, `HEAD`/`PATCH`/`DELETE` on
  `/api/v1/drive/uploads/:id`, and `GET /api/v1/drive/nodes/:id`. Every other
  route reads the request as signed out. As with a Kimono Reader's device
  token, the route comes from the proxy with a key only the server process
  knows, so a client cannot claim a route it isn't on.
- **The Drive routes** then hold it to its folder: a new file must go in that
  folder, a replace must be of a file already in it, and `nodes/:id` answers
  for that folder and what is inside it and nothing else.

So a key can add and overwrite files in its folder, and read what it put
there. It cannot look at the rest of Drive, make more keys, rename or trash
anything, or touch Books, Notes, People or the VPN.

## Making one

`POST /api/v1/drive/keys` with `{ name, folder }`, signed in as yourself (a
key cannot mint keys). The answer carries the key once — only its hash is
kept, so a lost key is replaced, not recovered. `GET /api/v1/drive/keys`
lists them with where each one writes and when it was last used;
`PATCH`/`DELETE /api/v1/drive/keys/:id` renames or revokes. Revoking stops the
key at its next request and leaves everything it wrote alone. Signing out
everywhere ends every key, as it ends app and reader tokens.

## Using one

    Authorization: Bearer kd_…

and then the ordinary tus upload: create with `Upload-Length` and
`Upload-Metadata: filename <base64>`, then `PATCH` the bytes. The `folder` may
be left out: a key already names its folder, and a new file goes there.
To overwrite the copy already there, send `replaces <file id>` and
`base <its contentVersion>` instead of `folder`, and read the current
`contentVersion` from `GET /api/v1/drive/nodes/:id` first. If someone else's
edit landed in between, Drive keeps yours beside theirs rather than
overwriting it.
