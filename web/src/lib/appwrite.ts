import { Account, Client, Functions, Realtime, TablesDB } from 'appwrite';
import { DATABASE_ID as SHARED_DATABASE_ID } from '@shared/index.js';

// Seuls l'endpoint et l'ID du projet sont publics : aucune clé API dans le front.
export const ENDPOINT = import.meta.env.VITE_APPWRITE_ENDPOINT ?? 'https://xaw.gouraya.app/v1';
export const PROJECT_ID = import.meta.env.VITE_APPWRITE_PROJECT_ID ?? '';
export const DATABASE_ID = import.meta.env.VITE_APPWRITE_DATABASE_ID ?? SHARED_DATABASE_ID;

if (!PROJECT_ID || PROJECT_ID === '<PROJECT_ID>') {
  console.error('VITE_APPWRITE_PROJECT_ID manquant : copiez web/.env.example vers web/.env');
}

export const client = new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID);
export const account = new Account(client);
export const tablesDB = new TablesDB(client);
export const functions = new Functions(client);
export const realtime = new Realtime(client);
