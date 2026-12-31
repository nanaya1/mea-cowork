# Agent Note: Edit the signed-in account display name

Status: proposed

English | [中文](2026-12-06-personal-display-name.zh.md)

## Problem

Desktop users see their Cowork account name but cannot edit it. The reserved server profile route returns success without persisting changes.

## Proposal

Add a desktop OAuth endpoint that derives the account from the authenticated principal and requires a dedicated `profile:write` grant. Trim the input, require a nonblank name of at most 100 characters, and persist `showName` with normal audit metadata. Preserve the login username, contact details, and data-space identity.

Add a display name editor to desktop profile settings. After saving, refresh account details for settings, the sidebar, and the account menu. Offer explicit reauthorization when a user elects to edit with a read-only grant. Preserve sign-in and profile reads against older servers.

## Alternatives considered

A local alias only affects one device. Giving write access to the existing read scope would expand previously granted permissions. The reserved profile route uses a separate authentication mechanism and includes contact fields.

## Acceptance criteria

- AC1 — A write grant updates only its own active account's display name. Read-only grants and invalid input cannot alter data (verification: server integration)
- AC2 — A successful save updates the name in settings, the sidebar, and the account menu. A failed save preserves the prior name and displays an error (verification: renderer and Electron)
- AC3 — Older servers and existing grants still support login and profile reads. Existing grants obtain write access only through explicit reauthorization on a supporting server (verification: OAuth integration and Electron)

Server maintainers own server and OAuth integration verification. Desktop maintainers own renderer and Electron verification.

## Risks

Deployment must advertise the new scope and allow it for registered desktop clients before authorization can grant it.
