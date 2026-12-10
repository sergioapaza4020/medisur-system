import axios from 'axios';

type ApiErrorResponse = {
  message?: string | string[];
  error?: string;
};

const identityMessages = new Map([
  [
    'Ya existe una cuenta con ese correo electrónico o documento',
    'Ya existe una cuenta con ese correo electrónico o CI',
  ],
  [
    'Ingresa al menos 3 caracteres para buscar por nombre, correo o documento',
    'Ingresa al menos 3 caracteres para buscar por nombre, correo o CI',
  ],
  [
    'El correo electrónico o documento ya está registrado',
    'El correo electrónico o la Cédula de Identidad (CI) ya se registró',
  ],
  [
    'Ingresa un documento válido de entre 3 y 30 caracteres',
    'Ingresa una Cédula de Identidad (CI) válida de entre 3 y 30 caracteres',
  ],
]);

export function getApiErrorMessage(error: unknown): string {
  if (!axios.isAxiosError<ApiErrorResponse>(error)) {
    return 'Ha ocurrido un error inesperado';
  }

  const data = error.response?.data;

  if (typeof data?.message === 'string') {
    return identityMessages.get(data.message) ?? data.message;
  }

  if (Array.isArray(data?.message)) {
    return data.message.map((message) => identityMessages.get(message) ?? message).join('\n');
  }

  if (typeof data?.error === 'string') {
    return identityMessages.get(data.error) ?? data.error;
  }

  return 'Ha ocurrido un error inesperado';
}
