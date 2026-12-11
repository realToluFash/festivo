/* global output */
// sc-36033: how long since the last move the lead made was accepted, in output.ms, for a "within 1 second" check.
output.ms = Date.now() - output.at;
