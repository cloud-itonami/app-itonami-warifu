import type { PropertyDef as $PropertyDef } from '@osdk/client';
import { $osdkMetadata } from '../../OntologyMetadata.js';
import type { $ExpectedClientVersion } from '../../OntologyMetadata.js';
import type { SettlementRecord } from './SettlementRecord.js';
import type { RefundRequest } from './RefundRequest.js';
import type { DisputeCase } from './DisputeCase.js';
import type { SocialPostState } from './SocialPostState.js';
import type {
  PropertyKeys as $PropertyKeys,
  ObjectTypeDefinition as $ObjectTypeDefinition,
  ObjectMetadata as $ObjectMetadata,
} from '@osdk/client';
import type {
  ObjectSet as $ObjectSet,
  Osdk as $Osdk,
  OsdkObject as $OsdkObject,
  PropertyValueWireToClient as $PropType,
  SingleLinkAccessor as $SingleLinkAccessor,
} from '@osdk/client';

export namespace CardAuthorization {
  export type PropertyKeys =
    | 'amountUsdc'
    | 'authorizationTimestamp'
    | 'cardToken'
    | 'createdAt'
    | 'egressPermitted'
    | 'entityId'
    | 'executionMode'
    | 'governanceStatus'
    | 'guarded'
    | 'merchantId'
    | 'updatedAt'
    | 'validationDigest';

  export interface Links {
    readonly disputeCases: DisputeCase.ObjectSet;
    readonly refundRequests: RefundRequest.ObjectSet;
    readonly settlementRecords: SettlementRecord.ObjectSet;
    readonly socialPostStates: SocialPostState.ObjectSet;
  }

  export interface Props {
    /**
     *   property status: active
     *
     *   display name: 'AmountUsdc'
     */
    readonly amountUsdc: $PropType['double'] | undefined;
    /**
     *   property status: active
     *
     *   display name: 'AuthorizationTimestamp'
     */
    readonly authorizationTimestamp: $PropType['timestamp'] | undefined;
    /**
     *   property status: active
     *
     *   display name: 'CardToken'
     */
    readonly cardToken: $PropType['string'] | undefined;
    /**
     *   property status: active
     *
     *   display name: 'CreatedAt'
     */
    readonly createdAt: $PropType['timestamp'] | undefined;
    /**
     *   property status: active
     *
     *   display name: 'EgressPermitted'
     */
    readonly egressPermitted: $PropType['boolean'] | undefined;
    /**
     *   property status: active
     *
     *   display name: 'EntityId'
     */
    readonly entityId: $PropType['string'];
    /**
     *   property status: active
     *
     *   display name: 'ExecutionMode'
     */
    readonly executionMode: $PropType['string'] | undefined;
    /**
     *   property status: active
     *
     *   display name: 'GovernanceStatus'
     */
    readonly governanceStatus: $PropType['string'] | undefined;
    /**
     *   property status: active
     *
     *   display name: 'Guarded'
     */
    readonly guarded: $PropType['boolean'] | undefined;
    /**
     *   property status: active
     *
     *   display name: 'MerchantId'
     */
    readonly merchantId: $PropType['string'] | undefined;
    /**
     *   property status: active
     *
     *   display name: 'UpdatedAt'
     */
    readonly updatedAt: $PropType['timestamp'] | undefined;
    /**
     *   property status: active
     *
     *   display name: 'ValidationDigest'
     */
    readonly validationDigest: $PropType['string'] | undefined;
  }
  export type StrictProps = Props;

  export interface ObjectSet extends $ObjectSet<CardAuthorization, CardAuthorization.ObjectSet> {}

  export type OsdkInstance<
    OPTIONS extends never | '$rid' = never,
    K extends keyof CardAuthorization.Props = keyof CardAuthorization.Props,
  > = $Osdk.Instance<CardAuthorization, OPTIONS, K>;

  /** @deprecated use OsdkInstance */
  export type OsdkObject<
    OPTIONS extends never | '$rid' = never,
    K extends keyof CardAuthorization.Props = keyof CardAuthorization.Props,
  > = OsdkInstance<OPTIONS, K>;
}

export interface CardAuthorization extends $ObjectTypeDefinition {
  osdkMetadata: typeof $osdkMetadata;
  type: 'object';
  apiName: 'CardAuthorization';
  primaryKeyApiName: 'entityId';
  primaryKeyType: 'string';
  __DefinitionMetadata?: {
    objectSet: CardAuthorization.ObjectSet;
    props: CardAuthorization.Props;
    linksType: CardAuthorization.Links;
    strictProps: CardAuthorization.StrictProps;
    requiredProps: 'entityId';
    apiName: 'CardAuthorization';
    description: 'A zero-fee card authorization event captured by the Warifu actor, representing an initial hold on funds.';
    displayName: 'Card Authorization';
    icon: {
      type: 'blueprint';
      color: '#2D72D2';
      name: 'cube';
    };
    implements: [];
    interfaceMap: {
      DomainGovernedArtifact: {};
    };
    inverseInterfaceMap: {
      DomainGovernedArtifact: {};
    };
    links: {
      disputeCases: $ObjectMetadata.Link<DisputeCase, true>;
      refundRequests: $ObjectMetadata.Link<RefundRequest, true>;
      settlementRecords: $ObjectMetadata.Link<SettlementRecord, true>;
      socialPostStates: $ObjectMetadata.Link<SocialPostState, true>;
    };
    pluralDisplayName: '';
    primaryKeyApiName: 'entityId';
    primaryKeyType: 'string';
    properties: {
      /**
       *   property status: active
       *
       *   display name: 'AmountUsdc'
       */
      amountUsdc: $PropertyDef<'double', 'nullable', 'single'>;
      /**
       *   property status: active
       *
       *   display name: 'AuthorizationTimestamp'
       */
      authorizationTimestamp: $PropertyDef<'timestamp', 'nullable', 'single'>;
      /**
       *   property status: active
       *
       *   display name: 'CardToken'
       */
      cardToken: $PropertyDef<'string', 'nullable', 'single'>;
      /**
       *   property status: active
       *
       *   display name: 'CreatedAt'
       */
      createdAt: $PropertyDef<'timestamp', 'nullable', 'single'>;
      /**
       *   property status: active
       *
       *   display name: 'EgressPermitted'
       */
      egressPermitted: $PropertyDef<'boolean', 'nullable', 'single'>;
      /**
       *   property status: active
       *
       *   display name: 'EntityId'
       */
      entityId: $PropertyDef<'string', 'non-nullable', 'single'>;
      /**
       *   property status: active
       *
       *   display name: 'ExecutionMode'
       */
      executionMode: $PropertyDef<'string', 'nullable', 'single'>;
      /**
       *   property status: active
       *
       *   display name: 'GovernanceStatus'
       */
      governanceStatus: $PropertyDef<'string', 'nullable', 'single'>;
      /**
       *   property status: active
       *
       *   display name: 'Guarded'
       */
      guarded: $PropertyDef<'boolean', 'nullable', 'single'>;
      /**
       *   property status: active
       *
       *   display name: 'MerchantId'
       */
      merchantId: $PropertyDef<'string', 'nullable', 'single'>;
      /**
       *   property status: active
       *
       *   display name: 'UpdatedAt'
       */
      updatedAt: $PropertyDef<'timestamp', 'nullable', 'single'>;
      /**
       *   property status: active
       *
       *   display name: 'ValidationDigest'
       */
      validationDigest: $PropertyDef<'string', 'nullable', 'single'>;
    };
    rid: 'ri.CardAuthorization';
    status: 'ACTIVE';
    titleProperty: 'entityId';
    type: 'object';
    visibility: undefined;
  };
}

export const CardAuthorization = {
  type: 'object',
  apiName: 'CardAuthorization',
  osdkMetadata: $osdkMetadata,
  primaryKeyApiName: 'entityId',
  primaryKeyType: 'string',
  internalDoNotUseMetadata: {
    rid: 'ri.CardAuthorization',
  },
} satisfies CardAuthorization & { internalDoNotUseMetadata: { rid: string } } as CardAuthorization;
