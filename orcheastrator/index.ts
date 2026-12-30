import express from 'express';
import type { Request, Response } from 'express';
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { EC2Client, DescribeInstancesCommand } from "@aws-sdk/client-ec2";
import { AutoScalingClient, SetDesiredCapacityCommand, DescribeAutoScalingGroupsCommand, DescribeAutoScalingInstancesCommand, TerminateInstanceInAutoScalingGroup$, TerminateInstanceInAutoScalingGroupCommand } from "@aws-sdk/client-auto-scaling";
import dotenv from 'dotenv';

dotenv.config()

const app = express();

const s3Client = new S3Client({});

const client = new AutoScalingClient({ 
    region: "ap-south-1" , 
    credentials: {
       accessKeyId: process.env.AWS_ACCESS_KEY!,
       secretAccessKey: process.env.AWS_ACCESS_SECRET!,
       expiration: new Date(),
    }});



type Machine = {
    id?: number;
    inUse?: boolean;
    assignedProject?: string;
    length: number;
}

// push it to redis eventually
const MACHINES: Machine = [];

async function refreshInstances(){
    setInterval(async () => {
        const command = new DescribeInstancesCommand({AutoScalingGroupNames: 'vscode-autoscale'});
        const data = await client.send(command);
        const s3InstanceCommand = new DescribeInstancesCommand({
            InstanceIds: data.AutoScalingInstances?.map(x => x.instanceId)
        })

        const ec2Res = await s3Client.send(s3InstanceCommand);
        console.log(JSON.stringify(ec2Res.Reservations[0].Instances[0].PublicDnsName));
        refreshInstances();
    },10*1000);
}

refreshInstances(); // one time manual, than every 10 secs


app.post('/:projectId', async (req: Request, res: Response) => {
    const idleMachine = MACHINES.find(x => x.inUse == false);
    if(!idleMachine){
        // no idle machine
        res.status(404).send('No idle machine found');
        return;
    }
    idleMachine.inUse = true;
    // scale up

    const desiredCap = MACHINES.length + (5 - MACHINES.filter(x => x.inUse == false).length);
    // 5 idle machines always avaliable

    const input = {
    AutoScalingGroupName: "vscode-autoscale",
    DesiredCapacity: desiredCap,
    HonorCooldown: true || false,
}

    const command = new SetDesiredCapacityCommand(input);
    const data = await client.send(command); 

})


// console.log(data)

app.post('/destroy', async (req: Request, res: Response) => {
    const machineId: string = req.body.machineId;

    const command = new TerminateInstanceInAutoScalingGroupCommand({
        InstanceId: machineId,
        ShouldDecrementDesiredCapacity: true
    })
    client.send(command);
})

app.listen(3001, () => {
    console.log(`Active on port 3000`)
})