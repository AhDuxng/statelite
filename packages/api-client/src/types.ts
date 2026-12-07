import type { components } from './schema';

type Schemas = components['schemas'];

export type ApiNode = Schemas['Node'];
export type NodeList = Schemas['NodeList'];
export type TestModeApi = Schemas['TestMode'];
export type CreateSessionRequest = Schemas['CreateSessionRequest'];
export type CreateSessionResponse = Schemas['CreateSessionResponse'];
export type SessionContext = Schemas['SessionContext'];
export type SessionPending = Schemas['SessionPending'];
export type SessionResult = Schemas['SessionResult'];
export type Metrics = Schemas['Metrics'];
export type Series = Schemas['Series'];
export type Compare = Schemas['Compare'];
export type CompareGroup = Schemas['CompareGroup'];
export type Insights = Schemas['Insights'];
export type HistoryItem = Schemas['HistoryItem'];
export type HistoryPage = Schemas['HistoryPage'];
export type Usage = Schemas['Usage'];
export type Connection = Schemas['Connection'];
export type Methodology = Schemas['Methodology'];
export type ReportList = Schemas['ReportList'];
export type Report = Schemas['Report'];
export type ReportRow = Schemas['ReportRow'];
export type ApiError = Schemas['Error'];
