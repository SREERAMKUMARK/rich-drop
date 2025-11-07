// client/src/admin/AdminUsers.jsx
import { useCallback, useEffect, useState } from "react";
import api from "../api";
import socket, { safeEmit } from "../socket";
import AdminLayout from "./AdminLayout";

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  // map userId -> { deleting: bool, toggling: bool }
  const [userBusy, setUserBusy] = useState({});

  const setBusy = (id, patch) =>
    setUserBusy((s) => ({ ...s, [id]: { ...(s[id] || {}), ...patch } }));
  const clearBusy = (id, key) =>
    setUserBusy((s) => {
      const next = { ...(s || {}) };
      if (!next[id]) return next;
      if (key) {
        const copy = { ...next[id] };
        delete copy[key];
        next[id] = Object.keys(copy).length ? copy : undefined;
      } else {
        delete next[id];
      }
      return next;
    });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/api/admin/users");
      setUsers(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.warn("Failed to load users", err);
      alert(
        err?.response?.data?.error ||
          "Failed to load users. Check server logs or network."
      );
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();

    // named handler so off() works correctly
    const onUserChanged = (payload) => {
      if (!payload) return;
      const action = payload.action;
      const user = payload.user;
      if (!action || !user) {
        // fallback: reload full list
        load();
        return;
      }
      if (action === "added") {
        setUsers((u) => {
          if (u.find((x) => x._id === user._id)) return u;
          return [user, ...u];
        });
      } else if (action === "updated") {
        setUsers((u) => u.map((x) => (x._id === user._id ? user : x)));
      } else if (action === "removed") {
        setUsers((u) => u.filter((x) => x._id !== user._id));
      } else {
        load();
      }
    };

    try {
      socket.on("admin:user:changed", onUserChanged);
    } catch (e) {
      // ignore socket attach errors (socket may be undefined in some envs)
      console.warn("socket.on failed for admin:user:changed", e);
    }

    return () => {
      try {
        socket.off("admin:user:changed", onUserChanged);
      } catch (e) {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const toggleAdmin = async (user) => {
    if (!user || !user._id) return;
    const id = user._id;
    setBusy(id, { toggling: true });

    // keep previous role so we can revert on failure
    const prevRole = user.role || "user";
    try {
      const res = await api.post(`/api/admin/users/${id}/toggle-admin`);
      // server should emit admin:user:changed and update list via socket
      // apply server result if returned
      if (res?.data && res.data.user) {
        setUsers((u) => u.map((x) => (x._id === id ? res.data.user : x)));
        // also emit the event via the socket so other admin clients update quickly
        try {
          safeEmit("admin:user:changed", {
            action: "updated",
            user: res.data.user,
          });
        } catch (e) {}
      } else {
        // optimistic local update while we wait for socket or server event
        const newRole = prevRole === "admin" ? "user" : "admin";
        setUsers((u) =>
          u.map((x) => (x._id === id ? { ...x, role: newRole } : x))
        );
        // emit optimistic update for other clients
        try {
          safeEmit("admin:user:changed", {
            action: "updated",
            user: { ...user, role: prevRole === "admin" ? "user" : "admin" },
          });
        } catch (e) {}
      }
    } catch (err) {
      console.error("Failed toggle admin", err);
      const msg =
        err?.response?.data?.error ||
        err?.message ||
        "Failed to update role. Check server.";
      alert(msg);
      // revert any optimistic change (reload user from server if possible)
      try {
        const r = await api.get(`/api/admin/users`);
        setUsers(Array.isArray(r.data) ? r.data : users);
      } catch {
        // best effort; revert locally
        setUsers((u) =>
          u.map((x) => (x._id === id ? { ...x, role: prevRole } : x))
        );
      }
    } finally {
      clearBusy(id, "toggling");
    }
  };

  const deleteUser = async (user) => {
    if (!user || !user._id) return;
    if (!window.confirm("Delete user? This cannot be undone.")) return;
    const id = user._id;
    setBusy(id, { deleting: true });

    try {
      const res = await api.delete(`/api/admin/users/${id}`);
      // Remove user from list only after successful server response.
      setUsers((prev) => prev.filter((x) => x._id !== id));

      // Emit socket event so other admin clients remove the user immediately.
      try {
        safeEmit("admin:user:changed", {
          action: "removed",
          user: { _id: id },
        });
      } catch (e) {}
    } catch (err) {
      console.error("Delete user failed", err);
      const msg =
        err?.response?.data?.error ||
        err?.response?.statusText ||
        err?.message ||
        "Failed to delete user";
      alert(msg);
    } finally {
      clearBusy(id, "deleting");
    }
  };

  return (
    <AdminLayout>
      <div className="card p-3">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <h5 className="mb-0">Users</h5>
          <button className="btn btn-sm btn-outline-primary" onClick={load}>
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="text-center py-4">
            <div className="spinner-border" />
          </div>
        ) : users.length === 0 ? (
          <div className="text-center text-muted py-4">No users</div>
        ) : (
          <div className="table-responsive">
            <table className="table table-hover">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Role</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const busy = userBusy[u._id] || {};
                  return (
                    <tr key={u._id}>
                      <td>{u.name}</td>
                      <td>{u.email}</td>
                      <td>{u.phone || "-"}</td>
                      <td>{u.role || "user"}</td>
                      <td>
                        <button
                          className="btn btn-sm btn-outline-secondary me-2"
                          onClick={() => toggleAdmin(u)}
                          disabled={!!busy.toggling || !!busy.deleting}
                          aria-disabled={!!busy.toggling || !!busy.deleting}
                          title={
                            busy.toggling
                              ? "Updating..."
                              : u.role === "admin"
                              ? "Revoke admin"
                              : "Make admin"
                          }
                        >
                          {busy.toggling
                            ? "Updating..."
                            : u.role === "admin"
                            ? "Revoke admin"
                            : "Make admin"}
                        </button>
                        <button
                          className="btn btn-sm btn-outline-danger"
                          onClick={() => deleteUser(u)}
                          disabled={!!busy.deleting || !!busy.toggling}
                          aria-disabled={!!busy.deleting || !!busy.toggling}
                          title={busy.deleting ? "Deleting..." : "Delete user"}
                        >
                          {busy.deleting ? "Deleting..." : "Delete"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
