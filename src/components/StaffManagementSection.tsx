import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Mail,
  Shield,
  UserCheck,
  UserPlus,
  UserX,
  XCircle,
} from 'lucide-react';
import { Button, ConfirmDialog, InputField, Modal, SelectField } from './ui';
import { useApp } from '../context/AppContext';
import { Profile, StaffInvitation, StaffRole, getRoleLabel } from '../types';
import { formatDate } from '../utils/format';

export function StaffManagementSection() {
  const {
    profile,
    staffMembers,
    staffInvitations,
    inviteStaff,
    revokeInvite,
    updateStaffMember,
    isSchoolSuspended,
  } = useApp();

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<StaffRole>('bursar');
  const [inviteError, setInviteError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [revokeTarget, setRevokeTarget] = useState<StaffInvitation | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError('');
    setSubmitting(true);
    const res = await inviteStaff({
      email: inviteEmail,
      fullName: inviteName,
      role: inviteRole,
    });
    setSubmitting(false);
    if (!res.ok) {
      setInviteError(res.error || 'Could not create invitation.');
      return;
    }
    setInviteEmail('');
    setInviteName('');
    setInviteRole('bursar');
    setInviteOpen(false);
  };

  const handleRoleChange = async (member: Profile, nextRole: StaffRole) => {
    if (member.role === nextRole) return;
    setBusyId(member.id);
    await updateStaffMember(member.id, nextRole, member.isActive);
    setBusyId(null);
  };

  const handleActiveToggle = async (member: Profile) => {
    const safeRole: StaffRole = member.role === 'bursar' ? 'bursar' : 'staff';
    setBusyId(member.id);
    await updateStaffMember(member.id, safeRole, !member.isActive);
    setBusyId(null);
  };

  const pendingInvites = staffInvitations.filter((i) => i.status === 'Pending');
  const pastInvites = staffInvitations.filter((i) => i.status !== 'Pending');

  return (
    <div className="space-y-6">
      {/* Staff members card */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">School team &amp; roles</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Invite Bursars and Staff members by email. Users cannot assign themselves privileged roles.
            </p>
          </div>
          <Button
            size="sm"
            disabled={isSchoolSuspended}
            onClick={() => {
              setInviteError('');
              setInviteOpen(true);
            }}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Invite staff
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Member</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Joined</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {staffMembers.map((member) => {
                const isSelf = member.id === profile?.id;
                const isAdminMember = member.role === 'school_admin';
                const rowBusy = busyId === member.id;
                return (
                  <tr key={member.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-900">
                        {member.fullName || 'Unnamed user'}
                        {isSelf && (
                          <span className="ml-2 text-xs font-medium text-slate-500">(You)</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">{member.email}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      {isAdminMember || isSelf ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#174B87]">
                          <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                          {getRoleLabel(member.role)}
                        </span>
                      ) : (
                        <select
                          aria-label={`Change role for ${member.fullName}`}
                          value={member.role === 'bursar' ? 'bursar' : 'staff'}
                          disabled={rowBusy || isSchoolSuspended}
                          onChange={(e) => void handleRoleChange(member, e.target.value as StaffRole)}
                          className="min-h-[34px] px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none disabled:opacity-50"
                        >
                          <option value="bursar">Bursar</option>
                          <option value="staff">Staff</option>
                        </select>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {member.isActive ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Deactivated
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {member.createdAt ? formatDate(member.createdAt.slice(0, 10)) : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {isAdminMember || isSelf ? (
                        <span className="text-xs text-slate-400">Protected</span>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={rowBusy || isSchoolSuspended}
                          onClick={() => void handleActiveToggle(member)}
                        >
                          {member.isActive ? (
                            <>
                              <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                              Deactivate
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Reactivate
                            </>
                          )}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Role permissions summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            title: 'School Admin',
            desc: 'Full control over school profile, students, classes, sessions, fees, staff invitations, payments, receipts, and reports.',
          },
          {
            title: 'Bursar',
            desc: 'Can record payments, generate and print receipts, view financial reports, and read student, class, and fee directories.',
          },
          {
            title: 'Staff',
            desc: 'Read-only access to student and class directories. Payment history, receipts, and fee schedules are restricted in the database.',
          },
        ].map((card) => (
          <div key={card.title} className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            <h3 className="text-sm font-semibold text-slate-900">{card.title}</h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{card.desc}</p>
          </div>
        ))}
      </div>

      {/* Pending & past invitations */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">Staff invitations</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Invited staff can register using the exact email address below to automatically join your school with their pre-assigned role.
          </p>
        </div>

        {staffInvitations.length === 0 ? (
          <div className="p-8 text-center">
            <Mail className="h-7 w-7 text-slate-300 mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-700">No invitations sent yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Click &ldquo;Invite staff&rdquo; above to add a Bursar or Staff member.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Assigned role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Created</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {[...pendingInvites, ...pastInvites].map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900">{inv.email}</td>
                    <td className="py-3 px-4 text-slate-600">{inv.fullName || '—'}</td>
                    <td className="py-3 px-4 text-slate-700 font-medium">{getRoleLabel(inv.role)}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {inv.status === 'Pending' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309]">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          Pending
                        </span>
                      ) : inv.status === 'Accepted' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Accepted
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Revoked
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {inv.createdAt ? formatDate(inv.createdAt.slice(0, 10)) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {inv.status === 'Pending' ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setRevokeTarget(inv)}
                        >
                          Revoke
                        </Button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Invite modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite staff member"
        description="Pre-approve a Bursar or Staff account. They will join your school automatically when they sign up with this email."
        size="sm"
      >
        <form onSubmit={handleInviteSubmit} className="space-y-4">
          {inviteError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
              {inviteError}
            </div>
          )}
          <InputField
            label="Full name"
            value={inviteName}
            onChange={(e) => setInviteName(e.target.value)}
            placeholder="e.g. Chidinma Okafor"
          />
          <InputField
            label="Email address"
            type="email"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="bursar@yourschool.edu.ng"
            required
          />
          <SelectField
            label="Role"
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as StaffRole)}
            hint="Only Bursar and Staff roles can be invited from a school account."
          >
            <option value="bursar">Bursar (Payments, receipts &amp; reports)</option>
            <option value="staff">Staff (Read-only students &amp; classes)</option>
          </SelectField>
          <div className="flex justify-end gap-2.5 pt-2">
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Creating invite...' : 'Create invitation'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        onConfirm={() => {
          if (revokeTarget) void revokeInvite(revokeTarget.id);
        }}
        title="Revoke invitation?"
        message={`This will prevent ${revokeTarget?.email} from joining your school using this invitation.`}
        confirmLabel="Revoke invitation"
      />
    </div>
  );
}
