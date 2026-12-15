import type {
  ActionDefinition,
  ActionMetadata,
  ActionParam,
  ActionReturnTypeForOptions,
  ApplyActionOptions,
  ApplyBatchActionOptions,
} from '@osdk/client';
import { $osdkMetadata } from '../../OntologyMetadata.js';

export namespace advanceSocialPostState {
  // Represents the definition of the parameters for the action
  export type ParamsDefinition = {
    createdAt: {
      displayName: 'CreatedAt';
      multiplicity: false;
      nullable: false;
      type: 'timestamp';
    };
    currentState: {
      displayName: 'CurrentState';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    egressPermitted: {
      displayName: 'EgressPermitted';
      multiplicity: false;
      nullable: false;
      type: 'boolean';
    };
    entityId: {
      displayName: 'EntityId';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    executionMode: {
      displayName: 'ExecutionMode';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    governanceStatus: {
      displayName: 'GovernanceStatus';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    linkedAuthorizationId: {
      displayName: 'LinkedAuthorizationId';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    postedAt: {
      displayName: 'PostedAt';
      multiplicity: false;
      nullable: false;
      type: 'timestamp';
    };
    published: {
      displayName: 'Published';
      multiplicity: false;
      nullable: true;
      type: 'boolean';
    };
    retryCount: {
      displayName: 'RetryCount';
      multiplicity: false;
      nullable: true;
      type: 'integer';
    };
    updatedAt: {
      displayName: 'UpdatedAt';
      multiplicity: false;
      nullable: true;
      type: 'timestamp';
    };
    validationDigest: {
      displayName: 'ValidationDigest';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
  };

  /**
   * Transitions the social post state machine to the next state.
   */
  export interface Params {
    readonly createdAt: ActionParam.PrimitiveType<'timestamp'>;

    readonly currentState: ActionParam.PrimitiveType<'string'>;

    readonly egressPermitted: ActionParam.PrimitiveType<'boolean'>;

    readonly entityId: ActionParam.PrimitiveType<'string'>;

    readonly executionMode: ActionParam.PrimitiveType<'string'>;

    readonly governanceStatus: ActionParam.PrimitiveType<'string'>;

    readonly linkedAuthorizationId: ActionParam.PrimitiveType<'string'>;

    readonly postedAt: ActionParam.PrimitiveType<'timestamp'>;

    readonly published?: ActionParam.PrimitiveType<'boolean'> | null;

    readonly retryCount?: ActionParam.PrimitiveType<'integer'> | null;

    readonly updatedAt?: ActionParam.PrimitiveType<'timestamp'> | null;

    readonly validationDigest: ActionParam.PrimitiveType<'string'>;
  }

  // Represents a fqn of the action
  export interface Signatures {
    /**
     * Transitions the social post state machine to the next state.
     */
    applyAction<OP extends ApplyActionOptions>(
      args: advanceSocialPostState.Params,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;

    batchApplyAction<OP extends ApplyBatchActionOptions>(
      args: ReadonlyArray<advanceSocialPostState.Params>,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;
  }
}

/**
 * Transitions the social post state machine to the next state.
 *
 * **Note on null values:** _For optional parameters, explicitly providing a null value instead of undefined
 * can change the behavior of the applied action. If prefills are configured, null prevents them
 * from being applied. If a parameter modifies an object's property, null will clear the data from
 * the object, whereas undefined would not modify that property._
 * @param {ActionParam.PrimitiveType<"timestamp">} createdAt
 * @param {ActionParam.PrimitiveType<"string">} currentState
 * @param {ActionParam.PrimitiveType<"boolean">} egressPermitted
 * @param {ActionParam.PrimitiveType<"string">} entityId
 * @param {ActionParam.PrimitiveType<"string">} executionMode
 * @param {ActionParam.PrimitiveType<"string">} governanceStatus
 * @param {ActionParam.PrimitiveType<"string">} linkedAuthorizationId
 * @param {ActionParam.PrimitiveType<"timestamp">} postedAt
 * @param {ActionParam.PrimitiveType<"boolean">} [published]
 * @param {ActionParam.PrimitiveType<"integer">} [retryCount]
 * @param {ActionParam.PrimitiveType<"timestamp">} [updatedAt]
 * @param {ActionParam.PrimitiveType<"string">} validationDigest
 */
export interface advanceSocialPostState extends ActionDefinition<advanceSocialPostState.Signatures> {
  __DefinitionMetadata?: {
    apiName: 'advanceSocialPostState';
    description: 'Transitions the social post state machine to the next state.';
    displayName: 'Advance Social Post State';
    modifiedEntities: {
      SocialPostState: {
        created: true;
        modified: false;
      };
    };
    parameters: advanceSocialPostState.ParamsDefinition;
    rid: 'ri.action.advance-social-post-state';
    status: 'ACTIVE';
    type: 'action';
    unsanitizedApiName: 'advance-social-post-state';

    signatures: advanceSocialPostState.Signatures;
  };
  apiName: 'advanceSocialPostState';
  type: 'action';
  unsanitizedApiName: 'advance-social-post-state';
  osdkMetadata: typeof $osdkMetadata;
}

export const advanceSocialPostState: advanceSocialPostState = {
  apiName: 'advanceSocialPostState',
  type: 'action',
  unsanitizedApiName: 'advance-social-post-state',
  osdkMetadata: $osdkMetadata,
};
