import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorText } from './api';

const base = { email: z.string().email(), password: z.string().min(1).max(72) };
const schemas = {
  login: z.object(base),
  register: z.object({ ...base, name: z.string().trim().min(2), password: z.string().min(8).max(72) }),
};

export default function Auth() {
  const [mode, setMode] = useState('login');
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { errors, isSubmitting } } =
    useForm({ resolver: zodResolver(schemas[mode]) });
  const submit = (data) => api('post', `/auth/${mode}`, data)
    .then((user) => qc.setQueryData(['me'], user)).catch((e) => toast.error(errorText(e)));
  return (
    <form onSubmit={handleSubmit(submit)} className="mx-auto mt-3 max-w-xs space-y-3 p-4">
      <h1 className="text-lg font-semibold">{mode === 'login' ? 'Sign in to DeployTrack' : 'Create account'}</h1>
      {(mode === 'register' ? ['name', 'email', 'password'] : ['email', 'password']).map((f) => (
        <label key={f} className="block text-xs capitalize text-zinc-400">{f}
          <input {...register(f)} type={f === 'name' ? 'text' : f} className="input mt-1" />
          <span className="text-red-400">{errors[f]?.message}</span>
        </label>))}
      <button className="btn w-full" disabled={isSubmitting}>Continue</button>
      <button type="button" className="text-xs text-indigo-400" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? 'Create an account' : 'I already have an account'}
      </button>
    </form>
  );
}
