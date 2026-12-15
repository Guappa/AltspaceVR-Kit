// the roles a list may admit straight from the role token: the world's owner and its moderators
export type AdmittedRole = "owner" | "moderator";

export interface AccessList {
  // account ids on the list for good; they sit in the repo, so add anyone else through /access/admin
  accounts?: readonly string[];
  // every player whose role token carries one of these roles is on the list without being named
  roles?: readonly AdmittedRole[];
}

// The world's access lists the server answers /access from, by list name; /access/admin adds and removes accounts.
export const ACCESS: Readonly<Record<string, AccessList>> = {
  vip: { roles: ["owner", "moderator"] },
};
