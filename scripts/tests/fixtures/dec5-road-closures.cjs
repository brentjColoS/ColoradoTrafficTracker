// December 5, 2026 (MST). Selected retained observations, not a complete feed.
const at = time => new Date(`2026-12-05T${time}-07:00`).toISOString();
const incidents = [
  { id:'36779513265', side:'W', mile:247, place:'Floyd Hill', type:'Safety Closure',
    started:'15:02:23', first:'15:14:38', cleared:'17:38:47', coords:[-105.401,39.714] },
  { id:'36781867051', side:'E', mile:251, place:'El Rancho', type:'Spun Out / Slide Off',
    started:'17:57:43', first:'18:10:47', ended:'20:15:57', cleared:'20:18:40', coords:[-105.33,39.706] },
  { id:'36786285140', side:'E', mile:250, place:'El Rancho', type:'Safety Closure',
    started:'23:25:08', first:'23:30:30', cleared:'2026-12-06T00:18:29-07:00', coords:[-105.35,39.710] }
];
const times = value => value.includes('T') ? new Date(value).toISOString() : at(value);
const checkpoints = [
  ['15:19:58',54.9], ['18:21:26',42.5], ['19:54:08',38.0],
  ['20:22:55',35.02], ['20:23:59',35.4], ['21:24:45',38.5], ['23:39:01',54.8]
];
const means = [61.9,62.9,61.4,61.5,63.1,65.5,61.7,63.2,62.1,65.7,65.9,66.1,66.1,66.0,
  60.8,53.6,46.9,45.8,42.4,40.3,38.5,38.4,49.5,54.6];
// Quarter-hour means become available at the end of their bucket.
const afternoon = [66.06,66.06,66.06,65.63,63.39,62.61,59.81,57.55,56.50,53.88,53.09,
  50.86,48.43,48.07,46.56,44.70,44.33,45.90,46.44,46.35,44.39,42.89,41.00,41.13,
  40.64,40.63,41.19,38.94,38.20,36.75,39.58,39.40,36.33,37.82,38.81,40.64,49.41,
  49.49,47.40,51.51,53.55,53.53,54.51,56.65];
const reference = [65.2,66.24,65.76,65.21,65.68,66.1,66.02,66.01,66.14];
const hourly = {
  17: [[213,64.3],[240.5,16.0],[245,14.8],[247,19.3],[250,20.0],[259,29.3]],
  19: [[213,57.6],[240.5,14.8],[245,10.2],[247,29.9],[250,17.8],[259,29.1]],
  20: [[213,45.8],[240.5,13.3],[245,10.6],[247,25.9],[250,12.9],[259,26.8]],
  22: [[213,49.4],[240.5,44.5],[245,28.6],[247,28.7],[250,14.1],[259,33.8]]
};

function dec5Response(path, route, anchor, params) {
  const until = anchor.toISOString();
  if (/\/incidents\/(recent|timeline|shared)$/.test(path)) {
    const features = route !== 'I70' ? [] : incidents.filter(report => times(report.first) <= until)
      .map(({id,side,mile,place,type,started,first,ended,cleared,coords}) => {
        const active = times(cleared) > until;
        return {type:'Feature', id, geometry:{type:'Point',coordinates:coords}, properties:{
          corridor:route, incidentProvider:'cdot', providerEventId:`OpenTMS-Incident${id}`,
          incidentTypeLabel:type, sourceType:type, travelDirection:side, travelDirectionLabel:side === 'E' ? 'Eastbound' : 'Westbound',
          closestMileMarker:mile, sourceStartMarker:mile, sourceEndMarker:mile,
          sourceStartedAt:at(started), sourceEndedAt:active || !ended ? null : at(ended),
          firstSeenAt:at(first), lastSeenAt:active ? at(first) : times(cleared), active,
          normalizedStatus:active ? 'active' : 'cleared', closedDirections:active ? [side] : [],
          locationLabel:`${place} · MM ${mile}`,
          incidentDescription:active
            ? type === 'Safety Closure' ? 'Road closed due to safety concerns.' : 'Road closed due to a stalled vehicle.'
            : 'The roadway is reopened to traffic.',
          incidentImpactLabel:active ? 'All three travel lanes closed' : null
        }};
      });
    return {features};
  }
  if (path.endsWith('/history') && !path.includes('/zones/') && !path.includes('/variable-speed-limits/')) {
    if (route !== 'I70') return {samples:[]};
    const samples = checkpoints.map(([time, avgCurrentSpeed]) =>
      ({corridor:route, polledAt:at(time), avgCurrentSpeed}));
    if (params.get('limit') !== '1') {
      const afternoonStart = Date.parse(at('13:00:00'));
      samples.push(...afternoon.map((avgCurrentSpeed, i) => ({
        corridor:route, polledAt:new Date(afternoonStart+(i+1)*900_000).toISOString(), avgCurrentSpeed
      })));
    }
    return {samples:samples.filter(sample => sample.polledAt <= until)
      .sort((left,right) => right.polledAt.localeCompare(left.polledAt))
      .slice(0,Number(params.get('limit')) || samples.length)};
  }
  if (path.endsWith('/analytics/trends')) {
    return { buckets:route === 'I70' ? means.map((avgCurrentSpeed, h) => ({
      bucketStart:at(`${String(h).padStart(2,'0')}:00:00`), avgCurrentSpeed, sampleCount:56
    })).filter(bucket => Date.parse(bucket.bucketStart) + 3_600_000 <= anchor.getTime()) : [] };
  }
  if (path.endsWith('/analytics/baselines')) {
    return {corridor:route, profiles:route === 'I70' ? reference.map((meanSpeed, i) =>
      ({dayOfWeek:6,hourOfDay:14+i,meanSpeed,standardDeviation:3.5,sampleCount:13})) : []};
  }
  if (path.endsWith('/flow-cells/hourly')) {
    const start = new Date(Math.floor(anchor.getTime()/3_600_000)*3_600_000);
    const hour = (start.getUTCHours()+17)%24;
    const hourEnd = new Date(start.getTime()+3_600_000).toISOString();
    const midnight = Date.parse(at('00:00:00'));
    const cells = route === 'I70' && start.getTime() >= midnight && start.getTime() < midnight + 86_400_000
      ? hourly[hour] || [] : [];
    return {corridor:route, resolution:'HOURLY', hourStart:start.toISOString(), hourEnd,
      cells:cells.map(([startMileMarker,avgSpeedMph]) => ({
        startMileMarker, endMileMarker:startMileMarker+0.5, avgSpeedMph,
        direction:'COMBINED', observationCount:56, fullCellObservationCount:56,
        lastObservedAt:new Date(start.getTime()+3_599_000).toISOString()
      }))};
  }
  if (path.endsWith('/zones/trends')) return {points:[]};
  if (path.endsWith('/flow-cells/current')) return {cells:[]};
  return null;
}

module.exports = {dec5Response};
