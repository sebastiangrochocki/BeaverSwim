import {Bone, Matrix4, Quaternion, Vector3} from 'three';
import {clamp} from '../sim/river.ts';

// Solve in the thoracic frame (Blender local axes, +Y forward, +Z up).
// Each wrist aims for the front of the kit. The elbow pole keeps the upper
// arm outside the rib cage while the palm turns inward to support the belly.
export class Forelimb {
  private axis=new Vector3();
  private pole=new Vector3();
  private joint=new Vector3();
  private wrist=new Vector3();
  private basis=new Matrix4();
  private shoulderQ=new Quaternion();
  private elbowQ=new Quaternion();
  private handQ=new Quaternion();
  private a=new Vector3();
  private b=new Vector3();
  solve(arm:Bone,elbow:Bone,hand:Bone,seat:Bone,side:number,t:number) {
    const {wrist,axis,pole,joint,a,b,shoulderQ,elbowQ,handQ}=this;
    // The scapula glides forward with the lift.
    arm.position.lerp(a.set(side*.13,.066,-.10),t);
    wrist.copy(seat.position).add(a.set(.089*side,.048,-.068));
    axis.subVectors(wrist,arm.position);
    const upper=elbow.position.length(),lower=hand.position.length();
    const d=clamp(axis.length(),Math.abs(upper-lower)+.001,upper+lower-.001);
    axis.normalize();
    const projection=(upper*upper-lower*lower+d*d)/(2*d);
    pole.set(side*.72,-.72,-.36);
    pole.addScaledVector(axis,-axis.dot(pole)).normalize();
    joint.copy(axis).multiplyScalar(projection).addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-projection*projection)));
    shoulderQ.setFromUnitVectors(a.copy(elbow.position).normalize(),b.copy(joint).normalize());
    elbowQ.setFromUnitVectors(a.copy(hand.position).normalize(),b.copy(axis).multiplyScalar(d).sub(joint).normalize());
    // Align the finger fan around the kit, with the nails tipped down.
    a.set(-side,.10,-.30).normalize();
    b.set(side*.4,.65,-.87);
    pole.crossVectors(a,b).normalize();b.crossVectors(pole,a);
    handQ.setFromRotationMatrix(this.basis.makeBasis(pole,a,b));
    arm.quaternion.slerp(shoulderQ,t);
    hand.quaternion.slerp(handQ.premultiply(elbowQ.clone().invert()),t);
    elbow.quaternion.slerp(elbowQ.premultiply(shoulderQ.invert()),t);
  }
}
