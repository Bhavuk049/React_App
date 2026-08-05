import { useState } from "react";
import { Link } from "react-router-dom";
import { useAdminListUsersQuery } from "../../store/api/usersApi.js";
import { PaginationControls } from "../../components/PaginationControls.jsx";
import { SortableHeader } from "../../components/SortableHeader.jsx";
import { formatDate } from "../../utils/formatDate.js";

const EMPTY_USERS = [];
const DEFAULT_PAGINATION = { page: 1, pageSize: 10, total: 0, totalPages: 1 };

export function AdminUsersPage() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sortKey, setSortKey] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const { data: usersData } = useAdminListUsersQuery({ page, pageSize, sortKey, sortDirection });
  const users = usersData?.users ?? EMPTY_USERS;
  const pagination = usersData?.pagination ?? DEFAULT_PAGINATION;

  function handlePageSizeChange(value) {
    setPageSize(value);
    setPage(1);
  }

  function toggleSort(key) {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
    setPage(1);
  }

  return (
    <div>
      <h1 className="text-xl font-semibold text-neutral-900">Users</h1>

      <div className="mt-6 overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="min-w-full divide-y divide-neutral-200 text-sm">
          <thead className="bg-neutral-50 text-left text-neutral-500">
            <tr>
              <SortableHeader label="Name" sortKeyName="name" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <SortableHeader label="Email" sortKeyName="email" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <SortableHeader label="Phone" sortKeyName="phone" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <SortableHeader label="Role" sortKeyName="role" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <SortableHeader label="Verified" sortKeyName="verified" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <th className="px-4 py-3 font-medium">Addresses</th>
              <SortableHeader label="Joined" sortKeyName="joined" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <th className="px-4 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 font-medium text-neutral-900">
                  {[u.firstName, u.lastName].filter(Boolean).join(" ") || "—"}
                </td>
                <td className="px-4 py-3 text-neutral-500">{u.email}</td>
                <td className="px-4 py-3 text-neutral-500">{u.phone ?? "—"}</td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      u.role === "ADMIN" ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600"
                    }`}
                  >
                    {u.role}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {u.emailVerifiedAt ? (
                    <span className="text-green-600">Yes</span>
                  ) : (
                    <span className="text-neutral-400">No</span>
                  )}
                </td>
                <td className="px-4 py-3 text-neutral-500">{u._count.addresses}</td>
                <td className="px-4 py-3 text-neutral-500">
                  {formatDate(u.createdAt)}
                </td>
                <td className="px-4 py-3 text-right">
                  <Link to={`/admin/users/${u.id}`} className="font-medium text-neutral-600 hover:text-neutral-900">
                    View
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <PaginationControls
          pageSize={pageSize}
          pagination={pagination}
          onPageChange={setPage}
          onPageSizeChange={handlePageSizeChange}
        />
      </div>
    </div>
  );
}
